import { withAccount } from "@/app/lib/account-api";
import { codeNotSentResponse, codeSentResponse } from "@/app/lib/http";
import { CODE_VALID_MINUTES, sendLoginCode } from "@/app/lib/login-code";
import { limitKeys } from "@/app/lib/rate-limit";

// Emails the code that confirms deleting the account, so a signed-in device alone isn't enough
export async function POST(request: Request) {
  return withAccount(async (user) => {
    const from = { ...(await limitKeys(request)), account: String(user._id) };
    const result = await sendLoginCode(user.email, { purpose: "delete-account", name: user.name, from });
    if (!result.sent) return codeNotSentResponse(result);
    return codeSentResponse(result, CODE_VALID_MINUTES);
  });
}
