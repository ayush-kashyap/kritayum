import "server-only";
import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { requireDatabase, isDuplicateKeyError } from "@/app/lib/db";
import type { CodePurpose } from "@/app/lib/emails/login-code-email";
import { sendLoginCodeEmail } from "@/app/lib/mail";
import { LoginCodeModel } from "@/app/models/login-code";
import { EMAIL_PATTERN, UserModel } from "@/app/models/user";

export const CODE_VALID_MINUTES = 10;
const MAX_WRONG_TRIES = 5;
const RESEND_WAIT_SECONDS = 60;
const MAX_CODES_PER_HOUR = 5;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return EMAIL_PATTERN.test(email) ? email : null;
}

function hashCode(email: string, code: string) {
  return createHash("sha256").update(`${email}:${code}`).digest("hex");
}

export type SendResult =
  | { sent: true }
  | { sent: false; reason: "wait" | "hourly-limit"; retryAfterSeconds: number };

// Codes for every purpose share one record per address, so the sending limits cover them all.
// Any code proves the same thing: whoever enters it can read that inbox.
// name greets the customer; by default it's the name on the account that uses this email.
export async function sendLoginCode(
  email: string,
  { purpose = "sign-in", name }: { purpose?: CodePurpose; name?: string } = {},
): Promise<SendResult> {
  await requireDatabase();
  const now = Date.now();
  const existing = await LoginCodeModel.findOne({ email }).lean();

  if (existing?.sentAt) {
    const waitMs = existing.sentAt.getTime() + RESEND_WAIT_SECONDS * 1000 - now;
    if (waitMs > 0) return { sent: false, reason: "wait", retryAfterSeconds: Math.ceil(waitMs / 1000) };
  }

  const currentWindow =
    existing?.windowStart && now - existing.windowStart.getTime() < HOUR ? existing.windowStart : null;
  const windowStart = currentWindow ?? new Date(now);
  const sentThisHour = currentWindow ? (existing?.sendCount ?? 0) : 0;
  if (sentThisHour >= MAX_CODES_PER_HOUR) {
    const retryAfterSeconds = Math.ceil((windowStart.getTime() + HOUR - now) / 1000);
    return { sent: false, reason: "hourly-limit", retryAfterSeconds };
  }

  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  const expiresAt = new Date(now + CODE_VALID_MINUTES * MINUTE);
  const update = {
    codeHash: hashCode(email, code),
    expiresAt,
    wrongTries: 0,
    sentAt: new Date(now),
    windowStart,
    sendCount: sentThisHour + 1,
    purgeAt: new Date(Math.max(expiresAt.getTime(), windowStart.getTime() + HOUR)),
  };

  // Writes only if no other request sent a code since the read above, so two quick clicks send one email
  const busy: SendResult = { sent: false, reason: "wait", retryAfterSeconds: RESEND_WAIT_SECONDS };
  if (existing) {
    const { modifiedCount } = await LoginCodeModel.updateOne(
      { _id: existing._id, sentAt: existing.sentAt ?? null },
      update,
    );
    if (modifiedCount === 0) return busy;
  } else {
    try {
      await LoginCodeModel.create({ email, ...update });
    } catch (error) {
      if (isDuplicateKeyError(error)) return busy;
      throw error;
    }
  }

  try {
    // Returning customers are greeted by name. The email only goes to the address's owner,
    // so this doesn't reveal to anyone else whether the address has an account.
    const greetingName = name ?? (await UserModel.findOne({ email }, { name: 1 }).lean())?.name;
    await sendLoginCodeEmail(email, code, CODE_VALID_MINUTES, { name: greetingName, purpose });
  } catch (error) {
    // The email never went out, so the customer shouldn't have to wait or lose one of their codes
    await LoginCodeModel.updateOne(
      { email, codeHash: update.codeHash },
      { $unset: { codeHash: 1, expiresAt: 1, sentAt: 1 }, $inc: { sendCount: -1 } },
    );
    throw error;
  }
  return { sent: true };
}

export type CheckResult =
  | { result: "valid"; codeHash: string }
  | { result: "wrong"; triesLeft: number }
  // Covers codes that ran out of time, were already used or had too many wrong tries
  | { result: "expired" };

export async function checkLoginCode(email: string, code: string): Promise<CheckResult> {
  await requireDatabase();
  // Counts the try before comparing, so guesses sent in parallel can't get past the limit
  const record = await LoginCodeModel.findOneAndUpdate(
    {
      email,
      codeHash: { $exists: true },
      expiresAt: { $gt: new Date() },
      wrongTries: { $lt: MAX_WRONG_TRIES },
    },
    { $inc: { wrongTries: 1 } },
    { returnDocument: "after" },
  ).lean();
  if (!record?.codeHash) return { result: "expired" };

  const matches = timingSafeEqual(
    Buffer.from(record.codeHash, "hex"),
    Buffer.from(hashCode(email, code), "hex"),
  );
  if (!matches) return { result: "wrong", triesLeft: MAX_WRONG_TRIES - record.wrongTries };

  // A right code isn't a wrong try, so give it back
  await LoginCodeModel.updateOne({ _id: record._id }, { $inc: { wrongTries: -1 } });
  return { result: "valid", codeHash: record.codeHash };
}

// Makes the code unusable; false means another request used it first
export async function consumeLoginCode(email: string, codeHash: string) {
  const { modifiedCount } = await LoginCodeModel.updateOne(
    { email, codeHash },
    // Clearing sentAt lifts the 1-minute wait, so a customer who signs out can sign straight
    // back in. The limit of codes per hour still applies.
    { $unset: { codeHash: 1, expiresAt: 1, sentAt: 1 } },
  );
  return modifiedCount === 1;
}
