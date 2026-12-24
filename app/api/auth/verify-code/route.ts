import { Error as MongooseError } from "mongoose";
import { moveGuestCartToAccount } from "@/app/lib/cart";
import { isDatabaseUnavailable, isDuplicateKeyError, requireDatabase } from "@/app/lib/db";
import { codeProblemResponse, readJsonBody, tooManyRequests, unavailableResponse, waitText } from "@/app/lib/http";
import { checkLoginCode, normalizeEmail, consumeLoginCode } from "@/app/lib/login-code";
import { hashPassword } from "@/app/lib/password";
import { passwordProblem } from "@/app/lib/password-rules";
import { ipKey, LIMITS, takeRateLimits } from "@/app/lib/rate-limit";
import { createSession, endOtherSessions } from "@/app/lib/session";
import { UserModel, toPublicUser } from "@/app/models/user";

const PROFILE_FIELDS = ["name", "gender", "dob"] as const;

const invalid = (fields: Record<string, string>) =>
  Response.json({ error: "Check your details", reason: "invalid-details", fields }, { status: 400 });

// The emailed code, from the sign-in page. It proves the customer reads that inbox, and leads to a password:
// - a new email first answers "needs-profile"; sending the same code again with name, gender, dob
//   and password creates the account and signs it in;
// - an existing account answers "needs-password" (reset: true when it already has one); sending
//   the same code again with password sets it, signs out every other device and signs in here.
// The code stays valid between the two calls. Limited per IP address here, and per email address
// in checkLoginCode, so codes can't be guessed.
export async function POST(request: Request) {
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;

  const email = normalizeEmail(body.email);
  const code = typeof body.code === "string" ? body.code.trim() : "";
  if (!email || !/^\d{6}$/.test(code)) {
    return Response.json({ error: "Enter your email and the 6-digit code" }, { status: 400 });
  }
  const password = typeof body.password === "string" ? body.password : undefined;

  try {
    const ip = ipKey(request);
    const limit = await takeRateLimits([
      [LIMITS.codeChecksPerIp, ip],
      [LIMITS.codeChecksPerIpDaily, ip],
    ]);
    if (!limit.allowed) {
      const wait = waitText(limit.retryAfterSeconds);
      return tooManyRequests(limit.retryAfterSeconds, `Too many codes were entered from your network. Try again in ${wait}.`);
    }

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

    const check = await checkLoginCode(email, code, { network: ip });
    if (check.result !== "valid") return codeProblemResponse(check);

    // Right code, and more to come: the code stays valid while the customer fills in the rest
    if (!existingUser && !newUser) {
      return Response.json({ status: "needs-profile", requiredFields: [...PROFILE_FIELDS, "password"] });
    }
    if (existingUser && password === undefined) {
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
      } catch (error) {
        // Someone finished signing up with this email a moment ago. The code proves this is its
        // owner, so the password goes on that account.
        if (!isDuplicateKeyError(error)) throw error;
        user = await UserModel.findOneAndUpdate({ email }, { $set: passwordFields }, { returnDocument: "after" });
      }
    }
    if (!user) throw new Error("No account to sign in to after a valid code");

    await createSession(user._id);
    // What they put in the cart before signing in joins the cart saved with their account.
    // Signing in still works if that fails: the items stay in the browser for next time.
    await moveGuestCartToAccount(user._id).catch((error: unknown) => {
      console.error("Couldn't move the guest cart into the account:", error);
    });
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
