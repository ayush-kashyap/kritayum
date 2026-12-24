import { withAccount } from "@/app/lib/account-api";
import { codeNotSentResponse, codeSentResponse } from "@/app/lib/http";
import { CODE_VALID_MINUTES, sendLoginCode } from "@/app/lib/login-code";
import { ipKey } from "@/app/lib/rate-limit";

// Emails the code that confirms deleting the account, so a signed-in device alone isn't enough
export async function POST(request: Request) {
  return withAccount(async (user) => {
    const result = await sendLoginCode(user.email, { purpose: "delete-account", name: user.name, network: ipKey(request) });
    if (!result.sent) return codeNotSentResponse(result);
    return codeSentResponse(result, CODE_VALID_MINUTES);
  });
}
