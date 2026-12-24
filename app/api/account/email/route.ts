import { withAccount } from "@/app/lib/account-api";
import { isDuplicateKeyError } from "@/app/lib/db";
import { codeProblemResponse, readJsonBody } from "@/app/lib/http";
import { checkLoginCode, consumeLoginCode, normalizeEmail } from "@/app/lib/login-code";
import { limitKeys } from "@/app/lib/rate-limit";
import { toPublicUser } from "@/app/models/user";

// Second step of changing the account's email: the code sent to the new address confirms it.
// From then on the customer signs in with the new address.
export async function PATCH(request: Request) {
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;

  const email = normalizeEmail(body.email);
  const code = typeof body.code === "string" ? body.code.trim() : "";
  if (!email || !/^\d{6}$/.test(code)) {
    return Response.json({ error: "Enter the new email and the 6-digit code" }, { status: 400 });
  }

  return withAccount(async (user) => {
    const check = await checkLoginCode(email, code, await limitKeys(request));
    if (check.result !== "valid") return codeProblemResponse(check);
    if (!(await consumeLoginCode(email, check.codeHash))) return codeProblemResponse({ result: "expired" });

    user.email = email;
    try {
      await user.save();
    } catch (error) {
      // Someone signed up with this address after the code was sent
      if (!isDuplicateKeyError(error)) throw error;
      return Response.json(
        { error: "Another Kritayum account uses this email address", reason: "email-taken" },
        { status: 409 },
      );
    }
    return Response.json({ user: toPublicUser(user) });
  });
}
