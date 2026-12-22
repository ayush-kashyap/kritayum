import "server-only";
import type { EmailSender } from "@/app/lib/emails/composed-email";

// Sends the emails written in the admin panel through Resend's API (https://resend.com/docs).
//
// Settings, in .env.local:
//   RESEND_API_KEY  An API key from resend.com/api-keys. "Sending access" is enough. Without it, the
//                   SMTP password is used when SMTP_HOST is smtp.resend.com, as that is a Resend key too.
//   MAIL_FROM       Who the emails are from, like "Kritayum <hello@kritayum.in>". Its domain must
//                   be verified in Resend. The sign-in code emails use it too.
//   MAIL_SENDERS    Optional: more addresses the admin can choose to send from, separated by commas,
//                   like "Ayush at Kritayum <ayush@kritayum.in>, support@kritayum.in". An address
//                   without a name gets MAIL_FROM's name. Their domains must be verified in Resend too.
//   MAIL_REPLY_TO   Optional: where replies go, whichever address sent the email. Without it, replies
//                   go to the address it was sent from.

const API = "https://api.resend.com";

// Resend takes at most 100 emails in one request, and 10 requests a second for the whole team
export const BATCH_SIZE = 100;

export type OutgoingEmail = {
  // Like "Kritayum <hello@kritayum.in>"; MAIL_FROM when left out
  from?: string;
  to: string;
  // Where replies go, instead of MAIL_REPLY_TO or the sender
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
  headers?: Record<string, string>;
  tags?: { name: string; value: string }[];
};

export type SendResult =
  | { ok: true; ids: string[] }
  // stop: every later request would fail the same way (a refused key, the day's limit used up)
  | { ok: false; error: string; stop: boolean };

export function resendSettings() {
  const smtpIsResend = process.env.SMTP_HOST?.trim().toLowerCase() === "smtp.resend.com";
  const apiKey = process.env.RESEND_API_KEY?.trim() || (smtpIsResend ? process.env.SMTP_PASS?.trim() : "") || "";
  const from = process.env.MAIL_FROM?.trim() ?? "";
  if (!apiKey || !from) return null;
  return { apiKey, from, replyTo: process.env.MAIL_REPLY_TO?.trim() || null };
}

export const emailSendingReady = () => resendSettings() !== null;

const ADDRESS = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;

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
  const settings = resendSettings();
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

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type ResendError = { status: number; name: string; message: string; retryAfter: number | null };

async function readError(response: Response): Promise<ResendError> {
  const body: unknown = await response.json().catch(() => null);
  const record = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const inner = (record.error && typeof record.error === "object" ? record.error : record) as Record<string, unknown>;
  const retryAfter = Number(response.headers.get("retry-after"));
  return {
    status: response.status,
    name: typeof inner.name === "string" ? inner.name : "",
    message: typeof inner.message === "string" ? inner.message : typeof record.error === "string" ? record.error : "",
    retryAfter: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null,
  };
}

// Resend's answer as words for the admin, and whether the rest of a send should stop
function explain({ status, name, message }: ResendError): { error: string; stop: boolean } {
  const said = message ? ` Resend said: “${message.replace(/\s+/g, " ").trim().slice(0, 300)}”` : "";
  if (name === "daily_quota_exceeded") return { error: "Resend's daily email limit is used up. Send to the rest tomorrow.", stop: true };
  if (name === "monthly_quota_exceeded") return { error: "Resend's monthly email limit is used up.", stop: true };
  if (status === 401 || /api.?key/i.test(message) || ["missing_api_key", "restricted_api_key", "suspended_api_key", "invalid_permission"].includes(name)) {
    return { error: `Resend didn't accept the API key. Check RESEND_API_KEY.${said}`, stop: true };
  }
  if (status === 403) return { error: `Resend refused to send these.${said}`, stop: true };
  if (status === 429) return { error: "Resend is busy. Try again in a minute.", stop: true };
  if (status >= 500) return { error: "Resend isn't working right now. Try again in a few minutes.", stop: true };
  return { error: `Resend couldn't send these.${said}`, stop: true };
}

// Sends up to BATCH_SIZE emails in one request. The same idempotencyKey within 24 hours never
// sends twice, so a request that's tried again after a timeout or a network failure is safe.
export async function sendBatch(emails: OutgoingEmail[], idempotencyKey: string): Promise<SendResult> {
  const settings = resendSettings();
  if (!settings) return { ok: false, error: "Email sending isn't set up. Add RESEND_API_KEY and MAIL_FROM to the settings.", stop: true };
  const body = JSON.stringify(
    emails.map((email) => ({
      from: email.from ?? settings.from,
      to: [email.to],
      subject: email.subject,
      html: email.html,
      text: email.text,
      ...(email.replyTo || settings.replyTo ? { reply_to: email.replyTo || settings.replyTo } : {}),
      ...(email.headers ? { headers: email.headers } : {}),
      ...(email.tags ? { tags: email.tags } : {}),
    })),
  );

  let last: ResendError | null = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt > 0) await wait(Math.min((last?.retryAfter ?? 2 ** (attempt - 1)) * 1000, 10_000));
    let response: Response;
    try {
      response = await fetch(`${API}/emails/batch`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${settings.apiKey}`,
          "Content-Type": "application/json",
          // Resend turns away requests without one
          "User-Agent": "kritayum-admin/1.0",
          "Idempotency-Key": idempotencyKey,
        },
        body,
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      // No answer: Resend may or may not have sent them, and the same key makes trying again safe
      last = { status: 0, name: "network", message: "", retryAfter: null };
      continue;
    }
    if (response.ok) {
      const data: unknown = await response.json().catch(() => null);
      const rows = data && typeof data === "object" && Array.isArray((data as { data?: unknown }).data) ? (data as { data: unknown[] }).data : [];
      const ids = rows.map((row) => (row && typeof row === "object" && typeof (row as { id?: unknown }).id === "string" ? (row as { id: string }).id : ""));
      return { ok: true, ids };
    }
    last = await readError(response);
    // Worth another try: too many requests at once, the same request still in progress, Resend's own trouble
    const busy = last.name === "rate_limit_exceeded" || last.name === "concurrent_idempotent_requests" || last.status >= 500;
    if (!busy) break;
  }
  if (last?.status === 0) {
    return { ok: false, error: "Couldn't reach Resend, so these may or may not have gone out. Check the connection and try again.", stop: true };
  }
  return { ok: false, ...explain(last!) };
}
