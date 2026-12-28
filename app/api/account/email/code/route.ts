import { currentPasswordProblem, withAccount } from "@/app/lib/account-api";
import { codeNotSentResponse, codeSentResponse, readJsonBody } from "@/app/lib/http";
import { CODE_VALID_MINUTES, normalizeEmail, sendLoginCode } from "@/app/lib/login-code";
import { UserModel } from "@/app/models/user";
import { accountLimit, limitKeys, LIMITS } from "@/app/lib/rate-limit";

// First step of changing the account's email: { email, currentPassword }. Once the current password
// is checked, a code goes to the new address to prove it's theirs. An account without a password
// must create one first.
export async function POST(request: Request) {
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;

  const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
  const email = normalizeEmail(body.email);
  if (!email) {
    const error = "Enter a valid email address";
    return Response.json({ error, reason: "invalid-details", fields: { email: error } }, { status: 400 });
  }

  return withAccount(async (user) => {
    if (email === user.email) {
      const error = "That's already your email address";
      return Response.json({ error, reason: "invalid-details", fields: { email: error } }, { status: 400 });
    }
    const wrongPassword = await currentPasswordProblem(user, currentPassword);
    if (wrongPassword) return wrongPassword;
    const limited = await accountLimit(
      [LIMITS.emailChangesPerAccount, LIMITS.emailChangesPerAccountDaily],
      user._id,
      "You've tried a lot of email addresses just now.",
    );
    if (limited) return limited;
    if (await UserModel.exists({ email })) {
      const error = "Another Kritayum account uses this email address";
      return Response.json({ error, reason: "email-taken", fields: { email: error } }, { status: 409 });
    }

    const from = { ...(await limitKeys(request)), account: String(user._id) };
    const result = await sendLoginCode(email, { purpose: "change-email", name: user.name, from });
    if (!result.sent) return codeNotSentResponse(result);
    return codeSentResponse(result, CODE_VALID_MINUTES);
  });
}
