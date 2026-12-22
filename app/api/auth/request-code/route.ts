import { isDatabaseUnavailable } from "@/app/lib/db";
import { readJsonBody, tooManyCodesResponse, unavailableResponse } from "@/app/lib/http";
import { CODE_VALID_MINUTES, normalizeEmail, sendLoginCode } from "@/app/lib/login-code";

// Emails a 6-digit sign-in code. Works the same for new and existing customers,
// so this route never reveals whether an email address has an account.
export async function POST(request: Request) {
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;

  const email = normalizeEmail(body.email);
  if (!email) return Response.json({ error: "Enter a valid email address" }, { status: 400 });

  try {
    const result = await sendLoginCode(email);
    if (!result.sent) return tooManyCodesResponse(result.reason, result.retryAfterSeconds);
    return Response.json({ status: "sent", expiresInMinutes: CODE_VALID_MINUTES });
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      return unavailableResponse("We can't send sign-in codes right now. Try again in a few minutes.");
    }
    console.error("Couldn't send a sign-in code:", error);
    return Response.json({ error: "We couldn't send the code. Try again in a moment." }, { status: 500 });
  }
}
