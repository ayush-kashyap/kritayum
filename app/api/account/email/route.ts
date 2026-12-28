import { after } from "next/server";
import { currentPasswordProblem, withAccount } from "@/app/lib/account-api";
import { isDuplicateKeyError } from "@/app/lib/db";
import { renderEmailChangedEmail } from "@/app/lib/emails/account-email";
import { codeProblemResponse, readJsonBody } from "@/app/lib/http";
import { checkLoginCode, consumeLoginCode, normalizeEmail } from "@/app/lib/login-code";
import { sendEmail, senderAddress } from "@/app/lib/mail";
import { limitKeys } from "@/app/lib/rate-limit";
import { endOtherSessions } from "@/app/lib/session";
import { SUPPORT_EMAIL } from "@/app/lib/site";
import { toPublicUser } from "@/app/models/user";

// Tells the old address that the account's email changed, once the answer has gone. A failure is
// logged: the change itself stands.
function emailOldAddress(user: { _id: unknown; name?: string | null }, oldEmail: string, newEmail: string) {
  const changedAt = new Date();
  after(async () => {
    try {
      const email = renderEmailChangedEmail({ name: user.name ?? null, newEmail, changedAt, supportEmail: SUPPORT_EMAIL });
      const from = senderAddress() ?? `Kritayum <${SUPPORT_EMAIL}>`;
      await sendEmail({ from, to: oldEmail, replyTo: SUPPORT_EMAIL, ...email }, `email-changed-${String(user._id)}-${changedAt.getTime()}`);
    } catch (error) {
      console.error("Couldn't email the old address about an email change:", error);
    }
  });
}

// Second step of changing the account's email: { email, code, currentPassword }. The code sent to
// the new address confirms it, and the current password is checked again, as codes for any purpose
// prove the same thing. From then on the customer signs in with the new address: other devices are
// signed out, and the old address is told.
export async function PATCH(request: Request) {
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;

  const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
  const email = normalizeEmail(body.email);
  const code = typeof body.code === "string" ? body.code.trim() : "";
  if (!email || !/^\d{6}$/.test(code)) {
    return Response.json({ error: "Enter the new email and the 6-digit code" }, { status: 400 });
  }

  return withAccount(async (user) => {
    const wrongPassword = await currentPasswordProblem(user, currentPassword);
    if (wrongPassword) return wrongPassword;
    const check = await checkLoginCode(email, code, await limitKeys(request));
    if (check.result !== "valid") return codeProblemResponse(check);
    if (!(await consumeLoginCode(email, check.codeHash))) return codeProblemResponse({ result: "expired" });

    const oldEmail = user.email;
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
    await endOtherSessions(user._id, { keepCurrent: true });
    if (oldEmail !== email) emailOldAddress(user, oldEmail, email);
    return Response.json({ user: toPublicUser(user) });
  });
}
