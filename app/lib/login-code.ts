import "server-only";
import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { requireDatabase, isDuplicateKeyError } from "@/app/lib/db";
import type { CodePurpose } from "@/app/lib/emails/login-code-email";
import { sendLoginCodeEmail } from "@/app/lib/mail";
import { LIMITS, peekRateLimit, takeRateLimits, type Limit } from "@/app/lib/rate-limit";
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
  // resendInSeconds before another code can be asked for; codesLeft that can be today
  | { sent: true; resendInSeconds: number; codesLeft: number }
  // wait: the resend wait; too-many: 3 in 5 minutes; daily: 6 today. codeSent: this address
  // already has a code it can use, so the form can go on to it.
  | { sent: false; reason: "wait" | "too-many" | "daily"; retryAfterSeconds: number; codeSent: boolean };

// Who's asking: their device and network (rate-limit.ts limitKeys), and the signed-in account
// asking for a code for itself
export type CodeRequester = { device: string; network: string; account?: string };

const DAY = 24 * 60 * MINUTE;
const FIRST_WAIT_SECONDS = 60;

// The wait after the nth code in a row to an address: a minute after the first, twice as long after
// each one since (1, 2, 4, 8, 16 minutes)
export const waitAfter = (streak: number) => FIRST_WAIT_SECONDS * 2 ** Math.max(0, streak - 1);

const DAILY_SEND_LIMITS: Limit[] = [LIMITS.codeSendsPerDeviceDaily, LIMITS.codeSendsPerEmailDaily, LIMITS.codeSendsPerAccountDaily];

// Seconds until another code could go out, when one of the request's daily limits is used up;
// 0 when none is. Only looks: nothing is counted.
async function dailyWait(email: string, from: CodeRequester) {
  const checks: [Limit, string][] = [
    [LIMITS.codeSendsPerDeviceDaily, from.device],
    [LIMITS.codeSendsPerEmailDaily, email],
    ...(from.account ? ([[LIMITS.codeSendsPerAccountDaily, from.account]] as [Limit, string][]) : []),
  ];
  const left = await Promise.all(checks.map(([rule, key]) => peekRateLimit(rule, key)));
  return Math.max(0, ...left.filter(({ remaining }) => remaining === 0).map(({ freeInSeconds }) => freeInSeconds));
}

// Emails a code. Limited per device, per email address and per signed-in account (3 in 5 minutes,
// 6 a day; see LIMITS), never just per network, so people sharing one don't use up each other's
// codes. Each code to an address waits twice as long as the one before, until a right code is
// entered or a day passes. Codes for every purpose share one record per address: any code proves
// the same thing, that whoever enters it can read that inbox. name greets the customer; by default
// it's the name on the account that uses this email. "sign-in" picks the wording for the account
// (see CodePurpose); signingIn says the customer asked for a code to sign in rather than to reset
// their password, so an account with one is sent the sign-in wording.
export async function sendLoginCode(
  email: string,
  { purpose = "sign-in", name, from, signingIn = false }: { purpose?: CodePurpose; name?: string; from: CodeRequester; signingIn?: boolean },
): Promise<SendResult> {
  await requireDatabase();
  const existing = await LoginCodeModel.findOne({ email }).lean();
  const now = Date.now();
  const usable = Boolean(
    existing?.codeHash && existing.expiresAt && existing.expiresAt.getTime() > now && (existing.wrongTries ?? 0) < MAX_WRONG_TRIES,
  );

  // Asking again before the wait is up doesn't count against any limit
  const lastSentAt = existing?.lastSentAt?.getTime();
  const streak = lastSentAt && now - lastSentAt < DAY ? (existing?.sendStreak ?? 0) : 0;
  if (streak > 0 && lastSentAt) {
    const waitSeconds = Math.ceil((lastSentAt + waitAfter(streak) * 1000 - now) / 1000);
    if (waitSeconds > 0) {
      // When today's codes are used up too, says so now rather than after a wait that leads nowhere
      const daily = await dailyWait(email, from);
      if (daily > 0) return { sent: false, reason: "daily", retryAfterSeconds: Math.max(daily, waitSeconds), codeSent: usable };
      return { sent: false, reason: "wait", retryAfterSeconds: waitSeconds, codeSent: usable };
    }
  }

  const checks: [Limit, string][] = [
    [LIMITS.codeSendsPerDevice, from.device],
    [LIMITS.codeSendsPerDeviceDaily, from.device],
    [LIMITS.codeSendsPerEmail, email],
    [LIMITS.codeSendsPerEmailDaily, email],
    [LIMITS.codeSendsPerIp, from.network],
    ...(from.account
      ? ([
          [LIMITS.codeSendsPerAccount, from.account],
          [LIMITS.codeSendsPerAccountDaily, from.account],
        ] as [Limit, string][])
      : []),
  ];
  const limit = await takeRateLimits(checks);
  if (!limit.allowed) {
    const daily = limit.refused.some((rule) => DAILY_SEND_LIMITS.includes(rule));
    return { sent: false, reason: daily ? "daily" : "too-many", retryAfterSeconds: limit.retryAfterSeconds, codeSent: usable };
  }
  const codesLeft = Math.min(...checks.flatMap(([rule], index) => (DAILY_SEND_LIMITS.includes(rule) ? [limit.left[index].remaining] : [])));

  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  const sentAt = new Date(now);
  const expiresAt = new Date(now + CODE_VALID_MINUTES * MINUTE);
  const fields = {
    codeHash: hashCode(email, code),
    expiresAt,
    wrongTries: 0,
    sentAt,
    lastSentAt: sentAt,
    sendStreak: streak + 1,
    // Kept for a day, for the wait between codes; the code itself stops working when it expires
    purgeAt: new Date(now + DAY),
  };

  // Writes only if no other request sent a code to this address since the read above, so two quick
  // clicks send one email
  const busy = async (): Promise<SendResult> => {
    await limit.giveBack();
    return { sent: false, reason: "wait", retryAfterSeconds: FIRST_WAIT_SECONDS, codeSent: true };
  };
  if (existing) {
    const { modifiedCount } = await LoginCodeModel.updateOne(
      { _id: existing._id, sentAt: existing.sentAt ?? null, lastSentAt: existing.lastSentAt ?? null },
      { $set: fields },
    );
    if (modifiedCount === 0) return busy();
  } else {
    try {
      await LoginCodeModel.create({ email, ...fields });
    } catch (error) {
      if (isDuplicateKeyError(error)) return busy();
      await limit.giveBack();
      throw error;
    }
  }

  try {
    // Returning customers are greeted by name. The email only goes to the address's owner,
    // so this doesn't reveal to anyone else whether the address has an account.
    const account = name && purpose !== "sign-in" ? null : await UserModel.findOne({ email }, { name: 1, passwordSetAt: 1 }).lean();
    const wording: CodePurpose =
      purpose !== "sign-in" ? purpose : !account ? "sign-up" : !account.passwordSetAt ? "set-password" : signingIn ? "sign-in" : "reset-password";
    await sendLoginCodeEmail(email, code, CODE_VALID_MINUTES, { name: name ?? account?.name, purpose: wording });
  } catch (error) {
    // The email never went out, so the customer shouldn't have to wait or lose one of their codes
    await LoginCodeModel.updateOne(
      { email, codeHash: fields.codeHash },
      {
        $unset: { codeHash: 1, expiresAt: 1, sentAt: 1 },
        $set: { sendStreak: existing?.sendStreak ?? 0, ...(existing?.lastSentAt ? { lastSentAt: existing.lastSentAt } : {}) },
      },
    );
    await limit.giveBack();
    throw error;
  }
  return { sent: true, resendInSeconds: waitAfter(streak + 1), codesLeft };
}

export type CheckResult =
  | { result: "valid"; codeHash: string }
  // triesLeft: before the code stops working, or before the half-hour limit, whichever is sooner.
  // retryAfterSeconds: when codes can be entered again, once the limit is used up.
  | { result: "wrong"; triesLeft: number; retryAfterSeconds?: number }
  // Covers codes that ran out of time, were already used or had too many wrong tries
  | { result: "expired" }
  // Too many codes entered from this device or for this address just now
  | { result: "locked"; retryAfterSeconds: number };

// Checks a code entered from a device: 5 tries in half an hour per device and per address (see
// LIMITS), counted before comparing so guesses sent together can't get past them, and given back
// when the code is right or there's no code to guess.
export async function checkLoginCode(email: string, code: string, from: { device: string; network: string }): Promise<CheckResult> {
  await requireDatabase();
  const checks: [Limit, string][] = [
    [LIMITS.codeChecksPerDevice, from.device],
    [LIMITS.codeChecksPerEmail, email],
    [LIMITS.wrongCodesPerEmailDaily, email],
    [LIMITS.codeChecksPerIp, from.network],
  ];
  const limit = await takeRateLimits(checks);
  if (!limit.allowed) return { result: "locked", retryAfterSeconds: limit.retryAfterSeconds };

  // Counts the try against the code before comparing, so guesses sent in parallel can't get past it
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
    await limit.giveBack();
    return { result: "expired" };
  }

  const matches = timingSafeEqual(
    Buffer.from(record.codeHash, "hex"),
    Buffer.from(hashCode(email, code), "hex"),
  );
  if (!matches) {
    // The device, address and daily limits: the safety net against bots isn't the customer's to see
    const left = limit.left.slice(0, 3);
    const checksLeft = Math.min(...left.map(({ remaining }) => remaining));
    const triesLeft = Math.min(MAX_WRONG_TRIES - record.wrongTries, checksLeft);
    if (checksLeft > 0) return { result: "wrong", triesLeft };
    return { result: "wrong", triesLeft, retryAfterSeconds: Math.max(...left.map(({ freeInSeconds }) => freeInSeconds)) };
  }

  // A right code isn't a wrong try, and starts the address's row of codes again
  await Promise.all([
    LoginCodeModel.updateOne({ _id: record._id }, { $inc: { wrongTries: -1 }, $set: { sendStreak: 0 } }),
    limit.giveBack(),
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
