import "server-only";
import { createTransport } from "nodemailer";
import { renderLoginCodeEmail, type CodePurpose } from "@/app/lib/emails/login-code-email";
import { resendSettings, sendBatch } from "@/app/lib/resend";

let transporter: ReturnType<typeof createTransport> | undefined;

function getTransporter() {
  const host = process.env.SMTP_HOST;
  if (!host) return undefined;

  const port = Number(process.env.SMTP_PORT ?? 587);
  transporter ??= createTransport({
    host,
    port,
    // Port 465 uses TLS from the start; other ports switch to TLS with STARTTLS
    secure: port === 465,
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
      : undefined,
  });
  return transporter;
}

// name is the customer's name when they already have an account, for the greeting
export async function sendLoginCodeEmail(
  to: string,
  code: string,
  validForMinutes: number,
  { name, purpose = "sign-in" }: { name?: string | null; purpose?: CodePurpose } = {},
) {
  const mailer = getTransporter();
  if (!mailer) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("SMTP_HOST is not set, so sign-in codes can't be emailed");
    }
    // Lets sign-in be tried locally before email sending is set up
    console.info(`[dev] SMTP_HOST isn't set, so here is the ${purpose} code for ${to}: ${code}`);
    return;
  }

  const from = process.env.MAIL_FROM ?? process.env.SMTP_USER;
  if (!from) throw new Error("Set MAIL_FROM to the address sign-in emails are sent from");

  await mailer.sendMail({ from, to, ...renderLoginCodeEmail({ code, validForMinutes, name, purpose }) });
}

export type Email = {
  // Like "Kritayum <orders@kritayum.in>". Its domain must be one the email service lets the shop send from.
  from: string;
  to: string;
  // Where replies go, when not to the sender
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
};

// Sends one email the shop writes itself, like an order confirmation. Through Resend's API when it's
// set up (see resend.ts), where the same key never sends twice within a day, so trying again is
// safe; otherwise by SMTP. Without either, development prints it instead. Throws when it can't be sent.
export async function sendEmail(email: Email, idempotencyKey: string) {
  if (resendSettings()) {
    const result = await sendBatch([email], idempotencyKey);
    if (!result.ok) throw new Error(result.error);
    return;
  }
  const mailer = getTransporter();
  if (!mailer) {
    if (process.env.NODE_ENV === "production") throw new Error("SMTP_HOST is not set, so emails can't be sent");
    console.info(`[dev] SMTP_HOST isn't set, so this email to ${email.to} wasn't sent: “${email.subject}”\n${email.text}`);
    return;
  }
  await mailer.sendMail({ from: email.from, to: email.to, replyTo: email.replyTo, subject: email.subject, html: email.html, text: email.text });
}
