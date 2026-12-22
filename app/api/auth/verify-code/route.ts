import { Error as MongooseError } from "mongoose";
import { moveGuestCartToAccount } from "@/app/lib/cart";
import { isDatabaseUnavailable, isDuplicateKeyError, requireDatabase } from "@/app/lib/db";
import { readJsonBody, unavailableResponse } from "@/app/lib/http";
import { checkLoginCode, normalizeEmail, consumeLoginCode } from "@/app/lib/login-code";
import { createSession } from "@/app/lib/session";
import { UserModel, toPublicUser } from "@/app/models/user";

const PROFILE_FIELDS = ["name", "gender", "dob"] as const;

// Signs in with the emailed code. An existing customer is signed in straight away.
// For a new email the first call answers "needs-profile"; sending the same code again with
// name, gender and dob creates the account and signs it in.
export async function POST(request: Request) {
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;

  const email = normalizeEmail(body.email);
  const code = typeof body.code === "string" ? body.code.trim() : "";
  if (!email || !/^\d{6}$/.test(code)) {
    return Response.json({ error: "Enter your email and the 6-digit code" }, { status: 400 });
  }

  try {
    await requireDatabase();
    const existingUser = await UserModel.findOne({ email });

    // Checks a new customer's details before spending a try on the code
    let newUser: InstanceType<typeof UserModel> | undefined;
    if (!existingUser && PROFILE_FIELDS.some((field) => body[field] !== undefined)) {
      newUser = new UserModel({ email, name: body.name, gender: body.gender, dob: body.dob });
      const invalid = await newUser.validate().then(
        () => null,
        (error: unknown) => error,
      );
      if (invalid instanceof MongooseError.ValidationError) {
        const fields = Object.fromEntries(
          Object.entries(invalid.errors).map(([field, fieldError]) => [field, fieldError.message]),
        );
        return Response.json({ error: "Check your details", reason: "invalid-details", fields }, { status: 400 });
      }
      if (invalid) throw invalid;
    }

    const check = await checkLoginCode(email, code);
    if (check.result === "wrong") {
      return Response.json(
        { error: "That code isn't right", reason: "wrong-code", triesLeft: check.triesLeft },
        { status: 400 },
      );
    }
    const expired = Response.json(
      { error: "This code has expired or was already used. Ask for a new one.", reason: "expired-code" },
      { status: 400 },
    );
    if (check.result === "expired") return expired;

    if (!existingUser && !newUser) {
      // Right code but no account yet: the code stays valid while the customer adds their details
      return Response.json({ status: "needs-profile", requiredFields: PROFILE_FIELDS });
    }

    if (!(await consumeLoginCode(email, check.codeHash))) return expired;

    let user = existingUser;
    if (!user && newUser) {
      try {
        user = await newUser.save();
      } catch (error) {
        // Someone finished signing up with this email a moment ago: sign in to that account
        if (!isDuplicateKeyError(error)) throw error;
        user = await UserModel.findOne({ email });
      }
    }
    if (!user) throw new Error("No account to sign in to after a valid code");

    await createSession(user._id);
    // What they put in the cart before signing in joins the cart saved with their account.
    // Signing in still works if that fails: the items stay in the browser for next time.
    await moveGuestCartToAccount(user._id).catch((error: unknown) => {
      console.error("Couldn't move the guest cart into the account:", error);
    });
    return Response.json(
      { status: existingUser ? "signed-in" : "signed-up", user: toPublicUser(user) },
      { status: existingUser ? 200 : 201 },
    );
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      return unavailableResponse("We can't sign you in right now. Try again in a few minutes.");
    }
    console.error("Sign-in with a code failed:", error);
    return Response.json({ error: "Something went wrong. Try again." }, { status: 500 });
  }
}
