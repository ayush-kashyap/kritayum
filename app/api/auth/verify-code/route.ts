import { Error as MongooseError, type Types } from "mongoose";
import { panelAccessAtSignUp } from "@/app/lib/admin-access";
import { moveGuestCartToAccount } from "@/app/lib/cart";
import { isDatabaseUnavailable, isDuplicateKeyError, requireDatabase } from "@/app/lib/db";
import { renderSignUpAlertEmail } from "@/app/lib/emails/order-email";
import { codeProblemResponse, crossSiteResponse, fromAnotherSite, readJsonBody, unavailableResponse } from "@/app/lib/http";
import { checkLoginCode, normalizeEmail, consumeLoginCode } from "@/app/lib/login-code";
import { hashPassword } from "@/app/lib/password";
import { passwordProblem } from "@/app/lib/password-rules";
import { alertOwnersLater } from "@/app/lib/owner-alerts";
import { limitKeys } from "@/app/lib/rate-limit";
import { createSession, endOtherSessions } from "@/app/lib/session";
import { UserModel, toPublicUser } from "@/app/models/user";

const PROFILE_FIELDS = ["name", "gender", "dob"] as const;

// Signs in here. What they put in the cart before signing in joins the cart saved with their account;
// signing in still works if that fails, and the items stay in the browser for next time.
async function signInAs(userId: Types.ObjectId) {
  await createSession(userId);
  await moveGuestCartToAccount(userId).catch((error: unknown) => {
    console.error("Couldn't move the guest cart into the account:", error);
  });
}

const invalid = (fields: Record<string, string>) =>
  Response.json({ error: "Check your details", reason: "invalid-details", fields }, { status: 400 });

// The emailed code, from the sign-in page: { email, code, signIn?, password?, name?, gender?, dob? }.
// It proves the customer reads that inbox:
// - signIn: true, for an account with a password: signs in, and the password stays as it is
//   ("signed-in"). Passwords are the usual way in; this is the other one.
// - a new email first answers "needs-profile"; sending the same code again with name, gender, dob
//   and password creates the account and signs it in;
// - an existing account answers "needs-password" (reset: true when it already has one; always for
//   one made before passwords, which can't be used without one); sending the same code again with
//   password sets it, signs out every other device and signs in here.
// The code stays valid between the two calls. Limited per device and per email address in
// checkLoginCode (5 tries in half an hour), so codes can't be guessed.
export async function POST(request: Request) {
  if (fromAnotherSite(request.headers)) return crossSiteResponse();
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;

  const email = normalizeEmail(body.email);
  const code = typeof body.code === "string" ? body.code.trim() : "";
  if (!email || !/^\d{6}$/.test(code)) {
    return Response.json({ error: "Enter your email and the 6-digit code" }, { status: 400 });
  }
  const password = typeof body.password === "string" ? body.password : undefined;

  try {
    const from = await limitKeys(request);
    await requireDatabase();
    const existingUser = await UserModel.findOne({ email });

    // Checks the password and a new customer's details before spending a try on the code
    const passwordError = password === undefined ? null : passwordProblem(password, email);
    let newUser: InstanceType<typeof UserModel> | undefined;
    if (!existingUser && PROFILE_FIELDS.some((field) => body[field] !== undefined)) {
      newUser = new UserModel({ email, name: body.name, gender: body.gender, dob: body.dob });
      const problem = await newUser.validate().then(
        () => null,
        (error: unknown) => error,
      );
      if (problem && !(problem instanceof MongooseError.ValidationError)) throw problem;
      const fields: Record<string, string> = problem instanceof MongooseError.ValidationError
        ? Object.fromEntries(Object.entries(problem.errors).map(([field, fieldError]) => [field, fieldError.message]))
        : {};
      if (password === undefined) fields.password = "Choose a password";
      else if (passwordError) fields.password = passwordError;
      if (Object.keys(fields).length > 0) return invalid(fields);
    } else if (passwordError) {
      return invalid({ password: passwordError });
    }

    const check = await checkLoginCode(email, code, from);
    if (check.result !== "valid") return codeProblemResponse(check);

    // Right code, and more to come: the code stays valid while the customer fills in the rest
    if (!existingUser && !newUser) {
      return Response.json({ status: "needs-profile", requiredFields: [...PROFILE_FIELDS, "password"] });
    }
    if (existingUser && password === undefined) {
      if (body.signIn === true && existingUser.passwordSetAt) {
        if (!(await consumeLoginCode(email, check.codeHash))) return codeProblemResponse({ result: "expired" });
        await signInAs(existingUser._id);
        return Response.json({ status: "signed-in", user: toPublicUser(existingUser) });
      }
      return Response.json({ status: "needs-password", reset: Boolean(existingUser.passwordSetAt) });
    }
    if (!(await consumeLoginCode(email, check.codeHash))) return codeProblemResponse({ result: "expired" });

    const passwordFields = { passwordHash: await hashPassword(password!), passwordSetAt: new Date() };
    const hadPassword = Boolean(existingUser?.passwordSetAt);
    let user = existingUser;
    if (user) {
      await UserModel.updateOne({ _id: user._id }, { $set: passwordFields });
      user.passwordSetAt = passwordFields.passwordSetAt;
      // A new password signs out every device that knew the old one, or had no password at all
      await endOtherSessions(user._id, { keepCurrent: false });
    } else if (newUser) {
      newUser.set(passwordFields);
      try {
        user = await newUser.save();
        const joined = { name: user.name, email: user.email, joinedAt: user.createdAt ?? new Date() };
        // Someone with a role in the panel, or invited to one, is told apart from a customer
        alertOwnersLater(`customer-${String(user._id)}`, async () => ({
          ...renderSignUpAlertEmail({ ...joined, access: await panelAccessAtSignUp(joined.email) }),
          replyTo: joined.email,
        }));
      } catch (error) {
        // Someone finished signing up with this email a moment ago. The code proves this is its
        // owner, so the password goes on that account.
        if (!isDuplicateKeyError(error)) throw error;
        user = await UserModel.findOneAndUpdate({ email }, { $set: passwordFields }, { returnDocument: "after" });
      }
    }
    if (!user) throw new Error("No account to sign in to after a valid code");

    await signInAs(user._id);
    const status = !existingUser ? "signed-up" : hadPassword ? "password-reset" : "password-set";
    return Response.json({ status, user: toPublicUser(user) }, { status: existingUser ? 200 : 201 });
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      return unavailableResponse("We can't sign you in right now. Try again in a few minutes.");
    }
    console.error("Signing in with a code failed:", error);
    return Response.json({ error: "Something went wrong. Try again." }, { status: 500 });
  }
}
