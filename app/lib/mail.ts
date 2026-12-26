import "server-only";
import { createTransport } from "nodemailer";
import { isDuplicateKeyError, requireDatabase } from "@/app/lib/db";
import type { EmailSender } from "@/app/lib/emails/composed-email";
import { renderLoginCodeEmail, type CodePurpose } from "@/app/lib/emails/login-code-email";
import { EmailSendModel } from "@/app/models/email-send";

// Every email to customers goes out by SMTP through Brevo (https://www.brevo.com): sign-in codes,
// order emails and the emails written in the admin panel. Alerts to the shop's owners go through
// Cloudflare instead (owner-alerts.ts).
//
// Settings, in .env.local:
//   SMTP_HOST, SMTP_PORT  smtp-relay.brevo.com and 587 (switched to TLS with STARTTLS)
//   SMTP_USER, SMTP_PASS  The SMTP login and key from Brevo's "SMTP & API" page (an SMTP key, not an
//                         API key)
//   MAIL_FROM             Who emails are from, like "Kritayum <hello@kritayum.in>". Its domain must be
//                         authenticated in Brevo (Senders, domains & dedicated IPs), which covers every
//                         address there.
//   MAIL_SENDERS          Optional: more addresses the admin can choose to send from, separated by
//                         commas, like "Ayush at Kritayum <ayush@kritayum.in>, support@kritayum.in". An
//                         address without a name gets MAIL_FROM's name.
//   MAIL_REPLY_TO         Optional: where replies to admin emails go, whichever address sent them.
//                         Without it, replies go to the address it was sent from.
// Without SMTP_HOST, development prints emails instead of sending them.

let transporter: ReturnType<typeof createTransport> | undefined;

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

function getTransporter() {
  const host = process.env.SMTP_HOST?.trim();
  if (!host) return undefined;

  const port = Number(process.env.SMTP_PORT ?? 587);
  transporter ??= createTransport({
    host,
    port,
    // Port 465 uses TLS from the start. Other ports must switch to it with STARTTLS before logging
    // in, so the password never crosses the network in the clear (a test server on this machine aside).
    secure: port === 465,
    requireTLS: port !== 465 && !LOCAL_HOSTS.has(host),
    // Keeps a few connections open, so an email to many people doesn't log in for each one
    pool: true,
    maxConnections: 3,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
  return transporter;
}

// Whether email can be sent, and who from by default: null while SMTP_HOST or MAIL_FROM isn't set
export function mailSettings() {
  const from = process.env.MAIL_FROM?.trim() ?? "";
  if (!process.env.SMTP_HOST?.trim() || !from) return null;
  return { from, replyTo: process.env.MAIL_REPLY_TO?.trim() || null };
}

export const emailSendingReady = () => mailSettings() !== null;

export const ADDRESS = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;

// "Name <address>" or a bare address. A bare one gets defaultName.
function readSender(entry: string, defaultName: string): EmailSender | null {
  const match = entry.trim().match(/^"?([^"<>]*?)"?\s*<\s*([^<>\s]+)\s*>$/);
  const address = (match ? match[2] : entry).trim().toLowerCase();
  if (!ADDRESS.test(address)) return null;
  const name = (match?.[1].trim() || defaultName).replace(/["<>]/g, "");
  return { address, name, from: name ? `${name} <${address}>` : address };
}

// The addresses the admin can send from: MAIL_FROM first, then MAIL_SENDERS. Empty while sending
// isn't set up. Entries that aren't addresses, and the same address twice, are left out.
export function emailSenders(): EmailSender[] {
  const settings = mailSettings();
  if (!settings) return [];
  const main = readSender(settings.from, "") ?? { address: settings.from.toLowerCase(), name: "", from: settings.from };
  const defaultName = settings.from.match(/^"?([^"<>]*?)"?\s*</)?.[1].trim() ?? "";
  const senders = [main];
  for (const entry of (process.env.MAIL_SENDERS ?? "").split(/[,;\n]+/)) {
    const sender = entry.trim() && readSender(entry, defaultName);
    if (sender && !senders.some((known) => known.address === sender.address)) senders.push(sender);
  }
  return senders;
}

// MAIL_FROM as people see it
export const senderAddress = () => emailSenders()[0]?.from ?? null;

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

  const from = process.env.MAIL_FROM?.trim();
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

const ONCE_DAYS = 30;

// Runs send once for each key: the same key again within 30 days (a double click, two requests at
// once, a retry) does nothing. When send throws, the key is freed, so trying again can send it.
export async function sendOnce(key: string, send: () => Promise<unknown>) {
  await requireDatabase();
  const now = Date.now();
  try {
    await EmailSendModel.create({ _id: key, sentAt: new Date(now), purgeAt: new Date(now + ONCE_DAYS * 86_400_000) });
  } catch (error) {
    if (isDuplicateKeyError(error)) return;
    throw error;
  }
  try {
    await send();
  } catch (error) {
    await EmailSendModel.deleteOne({ _id: key }).catch(() => undefined);
    throw error;
  }
}

// Sends one email the shop writes itself, like an order confirmation, once for each key: the same
// key again within 30 days (a double click, two requests at once, a retry) sends nothing. Throws when
// it can't be sent, and then frees the key, so trying again can send it. Without SMTP_HOST,
// development prints it instead.
export async function sendEmail(email: Email, key: string) {
  const mailer = getTransporter();
  if (!mailer) {
    if (process.env.NODE_ENV === "production") throw new Error("SMTP_HOST is not set, so emails can't be sent");
    console.info(`[dev] SMTP_HOST isn't set, so this email to ${email.to} wasn't sent: “${email.subject}”\n${email.text}`);
    return;
  }
  await sendOnce(key, () =>
    mailer.sendMail({ from: email.from, to: email.to, replyTo: email.replyTo, subject: email.subject, html: email.html, text: email.text }),
  );
}

export type OutgoingEmail = {
  // Like "Kritayum <hello@kritayum.in>"; MAIL_FROM when left out
  from?: string;
  to: string;
  // Where replies go, instead of MAIL_REPLY_TO or the sender
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
};

export type SendResult =
  // messageId: the email's Message-ID, to find it in Brevo's logs
  | { ok: true; messageId: string }
  // stop: every later email would fail the same way (a refused login, the day's limit used up)
  | { ok: false; error: string; stop: boolean };

// The email service's answer as words for the admin, and whether the rest of a send should stop
function explain(error: unknown): { error: string; stop: boolean } {
  const { code, responseCode, response } = (error && typeof error === "object" ? error : {}) as {
    code?: unknown;
    responseCode?: unknown;
    response?: unknown;
  };
  const status = typeof responseCode === "number" ? responseCode : 0;
  const said = typeof response === "string" && response.trim() ? ` The email service said: “${response.replace(/\s+/g, " ").trim().slice(0, 300)}”` : "";
  if (code === "EAUTH" || status === 535) {
    return { error: `The email service didn't accept the SMTP login. Check SMTP_USER and SMTP_PASS.${said}`, stop: true };
  }
  // This address was turned away; the rest can still go
  if (code === "EENVELOPE") return { error: `This address was turned away.${said}`, stop: false };
  if (code === "ECONNECTION" || code === "ETIMEDOUT" || code === "ESOCKET" || code === "EDNS" || code === "ETLS" || code === "ECONNRESET") {
    return { error: "Couldn't reach the email service, so this may or may not have gone out. Try again in a few minutes.", stop: true };
  }
  if (status >= 400 && status < 500) {
    return { error: `The email service is busy, or today's sending limit is used up. Send to the rest later.${said}`, stop: true };
  }
  return { error: `The email service couldn't send this.${said}`, stop: true };
}

// Sends one email written in the admin panel. Never throws: says what went wrong instead.
export async function sendAdminEmail(email: OutgoingEmail): Promise<SendResult> {
  const settings = mailSettings();
  const mailer = getTransporter();
  if (!settings || !mailer) return { ok: false, error: "Email sending isn't set up. Add SMTP_HOST and MAIL_FROM to the settings.", stop: true };
  try {
    const info = await mailer.sendMail({
      from: email.from ?? settings.from,
      to: email.to,
      replyTo: email.replyTo || settings.replyTo || undefined,
      subject: email.subject,
      html: email.html,
      text: email.text,
    });
    return { ok: true, messageId: typeof info.messageId === "string" ? info.messageId : "" };
  } catch (error) {
    return { ok: false, ...explain(error) };
  }
}
