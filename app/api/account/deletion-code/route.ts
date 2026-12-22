import { withAccount } from "@/app/lib/account-api";
import { tooManyCodesResponse } from "@/app/lib/http";
import { CODE_VALID_MINUTES, sendLoginCode } from "@/app/lib/login-code";

// Emails the code that confirms deleting the account, so a signed-in device alone isn't enough
export async function POST() {
  return withAccount(async (user) => {
    const result = await sendLoginCode(user.email, { purpose: "delete-account", name: user.name });
    if (!result.sent) return tooManyCodesResponse(result.reason, result.retryAfterSeconds);
    return Response.json({ status: "sent", expiresInMinutes: CODE_VALID_MINUTES });
  });
}
