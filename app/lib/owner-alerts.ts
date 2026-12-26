import "server-only";
import { after } from "next/server";
import { createTransport } from "nodemailer";
import { ADDRESS, sendOnce } from "@/app/lib/mail";

// Alerts to the shop's owners, like a new order or a new customer, sent by SMTP through Cloudflare
// Email Service. Cloudflare delivers only to addresses verified on its account, so this writes to the
// owners' own inboxes only; every email to customers goes through Brevo (mail.ts).
//
// Settings, in .env.local and .env.production:
//   CLOUDFLARE_API_TOKEN  A Cloudflare API token with the "Email Sending: Edit" permission, on the
//                         account where kritayum.in is onboarded for Email Sending
//   ALERT_EMAILS          Who gets the alerts, separated by commas. Each must be verified in Cloudflare
//                         (Email Routing, Destination addresses). Each gets an email of their own:
//                         Cloudflare refuses a whole email when any address on it isn't verified.
//   ALERT_FROM            Optional: who alerts are from, like "Kritayum Alerts <welcome@kritayum.in>".
//                         An address on the domain onboarded for Email Sending. MAIL_FROM without it.
// Without the token or ALERT_EMAILS, development prints alerts instead, and production skips them,
// saying so once in the log: alerts never stop a customer's order or sign-up.

export type Alert = {
  subject: string;
  html: string;
  text: string;
  // Where replying goes, like the customer it's about
  replyTo?: string;
};

// Cloudflare takes email over TLS from the start, on port 465, and nothing else. The login is the
// fixed name "api_token", with the token as the password.
const SMTP_HOST = "smtp.mx.cloudflare.net";
const SMTP_PORT = 465;

function alertSettings() {
  const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
  const from = process.env.ALERT_FROM?.trim() || process.env.MAIL_FROM?.trim();
  const to = [
    ...new Set(
      (process.env.ALERT_EMAILS ?? "")
        .split(/[,;\s]+/)
        .map((address) => address.trim().toLowerCase())
        .filter((address) => ADDRESS.test(address)),
    ),
  ];
  if (!token || !from || to.length === 0) return null;
  return { token, from, to };
}

let transporter: ReturnType<typeof createTransport> | undefined;

function getTransporter(token: string) {
  transporter ??= createTransport({
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure: true,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
    auth: { user: "api_token", pass: token },
  });
  return transporter;
}

let warned = false;

// What the email service said when it refused an email, or the error's message
function refusal(error: unknown) {
  const { response, message } = (error && typeof error === "object" ? error : {}) as { response?: unknown; message?: unknown };
  return String(typeof response === "string" && response ? response : (message ?? error));
}

// Emails an alert to each address in ALERT_EMAILS, once for each key, like sendEmail. An address that
// can't get it (not verified in Cloudflare) is logged, and the others still do. Throws when none can,
// and then it can be sent again.
export async function alertOwners(alert: Alert, key: string) {
  const settings = alertSettings();
  if (!settings) {
    if (process.env.NODE_ENV !== "production") {
      console.info(
        `[dev] Owner alerts aren't set up (CLOUDFLARE_API_TOKEN, ALERT_EMAILS), so this one wasn't sent: “${alert.subject}”\n${alert.text}`,
      );
    } else if (!warned) {
      warned = true;
      console.warn("Owner alerts are off: set CLOUDFLARE_API_TOKEN and ALERT_EMAILS to send them.");
    }
    return;
  }
  await sendOnce(`alert-${key}`, async () => {
    const mailer = getTransporter(settings.token);
    const { from, to } = settings;
    const sent = await Promise.allSettled(
      to.map((address) => mailer.sendMail({ from, to: address, replyTo: alert.replyTo, subject: alert.subject, html: alert.html, text: alert.text })),
    );
    const failed = sent.flatMap((result, index) => (result.status === "rejected" ? [{ address: to[index], error: result.reason as unknown }] : []));
    for (const { address, error } of failed) {
      console.warn(`Couldn't send the alert “${alert.subject}” to ${address}: ${refusal(error)}`);
    }
    if (failed.length === to.length) throw failed[0].error;
  });
}

// Sends an alert once this response is sent, so the customer never waits for it, and an alert that
// fails changes nothing for them: it's logged. build says what the alert is, or null for none.
export function alertOwnersLater(key: string, build: () => Alert | null | Promise<Alert | null>) {
  after(async () => {
    try {
      const alert = await build();
      if (alert) await alertOwners(alert, key);
    } catch (error) {
      console.error(`Couldn't send the owners the alert ${key}:`, error);
    }
  });
}
