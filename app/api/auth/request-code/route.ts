import { isDatabaseUnavailable } from "@/app/lib/db";
import { codeNotSentResponse, codeSentResponse, crossSiteResponse, fromAnotherSite, readJsonBody, unavailableResponse } from "@/app/lib/http";
import { CODE_VALID_MINUTES, normalizeEmail, sendLoginCode } from "@/app/lib/login-code";
import { limitKeys } from "@/app/lib/rate-limit";

// Emails a 6-digit code: { email, signIn? }. It creates an account, sets or resets its password, or,
// with signIn: true, signs in to an account that has a password (the email is worded for that).
// Works the same for new and existing customers, so this route never reveals whether an email
// address has an account.
// Limited per device and per email address: 3 codes in 5 minutes and 6 a day, with a wait that
// doubles with every resend (see sendLoginCode).
export async function POST(request: Request) {
  if (fromAnotherSite(request.headers)) return crossSiteResponse();
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;

  const email = normalizeEmail(body.email);
  if (!email) return Response.json({ error: "Enter a valid email address" }, { status: 400 });

  try {
    const result = await sendLoginCode(email, { from: await limitKeys(request), signingIn: body.signIn === true });
    if (!result.sent) return codeNotSentResponse(result);
    return codeSentResponse(result, CODE_VALID_MINUTES);
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      return unavailableResponse("We can't send codes right now. Try again in a few minutes.");
    }
    console.error("Couldn't send a code:", error);
    return Response.json({ error: "We couldn't send the code. Try again in a moment." }, { status: 500 });
  }
}
