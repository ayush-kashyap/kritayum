import { withAccount } from "@/app/lib/account-api";
import { readJsonBody, tooManyCodesResponse } from "@/app/lib/http";
import { CODE_VALID_MINUTES, normalizeEmail, sendLoginCode } from "@/app/lib/login-code";
import { UserModel } from "@/app/models/user";

// First step of changing the account's email: a code goes to the new address to prove it's theirs
export async function POST(request: Request) {
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;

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
    if (await UserModel.exists({ email })) {
      const error = "Another Kritayum account uses this email address";
      return Response.json({ error, reason: "email-taken", fields: { email: error } }, { status: 409 });
    }

    const result = await sendLoginCode(email, { purpose: "change-email", name: user.name });
    if (!result.sent) return tooManyCodesResponse(result.reason, result.retryAfterSeconds);
    return Response.json({ status: "sent", expiresInMinutes: CODE_VALID_MINUTES });
  });
}
