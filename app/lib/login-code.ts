import "server-only";
import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { requireDatabase, isDuplicateKeyError } from "@/app/lib/db";
import type { CodePurpose } from "@/app/lib/emails/login-code-email";
import { sendLoginCodeEmail } from "@/app/lib/mail";
import { clearCodeStreak, releaseCodeSend, reserveCodeSend } from "@/app/lib/code-guard";
import { LIMITS, takeRateLimit, type Limit } from "@/app/lib/rate-limit";
import { LoginCodeModel } from "@/app/models/login-code";
import { EMAIL_PATTERN, UserModel } from "@/app/models/user";

export const CODE_VALID_MINUTES = 10;
const MAX_WRONG_TRIES = 5;

const MINUTE = 60_000;

export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return EMAIL_PATTERN.test(email) ? email : null;
}

function hashCode(email: string, code: string) {
  return createHash("sha256").update(`${email}:${code}`).digest("hex");
}

export type SendResult =
  // resendInSeconds before another code can be asked for; codesLeft before the network is blocked
  | { sent: true; resendInSeconds: number; codesLeft: number }
  // codeSent: this address already has a code it can use, so the form can go on to it
  | { sent: false; reason: "wait" | "too-many" | "blocked"; retryAfterSeconds: number; codeSent: boolean };

const take = (rule: Limit, key: string) => takeRateLimit(rule.action, key, rule.limit, rule.windowMs);

// Emails a code. The limits on sending are per network (lib/code-guard.ts), not per email
// address, so asking for codes to someone else's address can't stop them getting theirs.
// Codes for every purpose share one record per address: any code proves the same thing, that
// whoever enters it can read that inbox. name greets the customer; by default it's the name on
// the account that uses this email. "sign-in" picks the wording for the account (see CodePurpose).
export async function sendLoginCode(
  email: string,
  { purpose = "sign-in", name, network }: { purpose?: CodePurpose; name?: string; network: string },
): Promise<SendResult> {
  await requireDatabase();
  const existing = await LoginCodeModel.findOne({ email }).lean();
  const usable = Boolean(
    existing?.codeHash && existing.expiresAt && existing.expiresAt.getTime() > Date.now() && (existing.wrongTries ?? 0) < MAX_WRONG_TRIES,
  );

  const check = await reserveCodeSend(network);
  if (!check.allowed) return { sent: false, reason: check.reason, retryAfterSeconds: check.retryAfterSeconds, codeSent: usable };

  const now = Date.now();
  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  const expiresAt = new Date(now + CODE_VALID_MINUTES * MINUTE);
  const fields = { codeHash: hashCode(email, code), expiresAt, wrongTries: 0, sentAt: new Date(now), purgeAt: expiresAt };

  // Writes only if no other request sent a code to this address since the read above, so two quick
  // clicks send one email
  const busy = async (): Promise<SendResult> => {
    await releaseCodeSend(check.reservation);
    return { sent: false, reason: "wait", retryAfterSeconds: check.waitSeconds, codeSent: true };
  };
  if (existing) {
    const { modifiedCount } = await LoginCodeModel.updateOne(
      { _id: existing._id, sentAt: existing.sentAt ?? null },
      { $set: fields },
    );
    if (modifiedCount === 0) return busy();
  } else {
    try {
      await LoginCodeModel.create({ email, ...fields });
    } catch (error) {
      if (isDuplicateKeyError(error)) return busy();
      await releaseCodeSend(check.reservation);
      throw error;
    }
  }

  try {
    // Returning customers are greeted by name. The email only goes to the address's owner,
    // so this doesn't reveal to anyone else whether the address has an account.
    const account = name && purpose !== "sign-in" ? null : await UserModel.findOne({ email }, { name: 1, passwordSetAt: 1 }).lean();
    const wording: CodePurpose = purpose !== "sign-in" ? purpose : !account ? "sign-up" : account.passwordSetAt ? "reset-password" : "set-password";
    await sendLoginCodeEmail(email, code, CODE_VALID_MINUTES, { name: name ?? account?.name, purpose: wording });
  } catch (error) {
    // The email never went out, so the customer shouldn't have to wait or lose one of their codes
    await LoginCodeModel.updateOne({ email, codeHash: fields.codeHash }, { $unset: { codeHash: 1, expiresAt: 1, sentAt: 1 } });
    await releaseCodeSend(check.reservation);
    throw error;
  }
  return { sent: true, resendInSeconds: check.waitSeconds, codesLeft: check.codesLeft };
}

export type CheckResult =
  | { result: "valid"; codeHash: string }
  | { result: "wrong"; triesLeft: number }
  // Covers codes that ran out of time, were already used or had too many wrong tries
  | { result: "expired" }
  // Too many wrong codes for this email address today, across all its codes
  | { result: "locked"; retryAfterSeconds: number };

// network is where the code was entered from: a right code there starts its row of codes again
export async function checkLoginCode(email: string, code: string, { network }: { network?: string } = {}): Promise<CheckResult> {
  await requireDatabase();
  // Each code allows 5 wrong tries, and new codes keep coming, so the address also has a daily
  // limit of wrong codes: guessing one would take hundreds of years. Counted before comparing, like
  // the code's own tries, and given back when the code is right or there's no code to guess.
  const guess = await take(LIMITS.wrongCodesPerEmailDaily, email);
  if (!guess.allowed) return { result: "locked", retryAfterSeconds: guess.retryAfterSeconds };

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
  if (!record?.codeHash) {
    await guess.giveBack();
    return { result: "expired" };
  }

  const matches = timingSafeEqual(
    Buffer.from(record.codeHash, "hex"),
    Buffer.from(hashCode(email, code), "hex"),
  );
  if (!matches) return { result: "wrong", triesLeft: MAX_WRONG_TRIES - record.wrongTries };

  // A right code isn't a wrong try, so give it back
  await Promise.all([
    LoginCodeModel.updateOne({ _id: record._id }, { $inc: { wrongTries: -1 } }),
    guess.giveBack(),
    network ? clearCodeStreak(network) : undefined,
  ]);
  return { result: "valid", codeHash: record.codeHash };
}

// Makes the code unusable; false means another request used it first
export async function consumeLoginCode(email: string, codeHash: string) {
  const { modifiedCount } = await LoginCodeModel.updateOne(
    { email, codeHash },
    { $unset: { codeHash: 1, expiresAt: 1, sentAt: 1 } },
  );
  return modifiedCount === 1;
}
