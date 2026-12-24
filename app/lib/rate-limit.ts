import "server-only";
import type { mongo } from "mongoose";
import { requireDatabase } from "@/app/lib/db";
import { clientIp, tooManyRequests, waitText } from "@/app/lib/http";
import { RateLimitModel } from "@/app/models/rate-limit";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

// Every limit on the site, in one place to tune: at most `limit` requests in any `windowMs`.
// Limits per IP address are loose, because many people can share one (mobile networks in India
// put whole neighbourhoods behind one address); limits per account or email address are tight.
export const LIMITS = {
  // Sending emailed codes has its own limits, per network, in lib/code-guard.ts: 3 in 5 minutes, a
  // wait that doubles with each resend, and a block for good on the 6th resend in a row.
  // Entering a sign-in code, from one IP address, right or wrong
  codeChecksPerIp: { action: "code-check", limit: 20, windowMs: 10 * MINUTE },
  codeChecksPerIpDaily: { action: "code-check-day", limit: 100, windowMs: DAY },
  // Wrong codes for one email address, across all its codes. Each code also stops working
  // after 5 wrong tries.
  wrongCodesPerEmailDaily: { action: "code-wrong", limit: 10, windowMs: DAY },
  // Signing in with a password: tries from one network, and wrong passwords for one email address
  // (a right one is given back). Someone locked out can still reset their password with a code.
  passwordTriesPerIp: { action: "password-try", limit: 20, windowMs: 10 * MINUTE },
  wrongPasswordsPerEmail: { action: "password-wrong", limit: 10, windowMs: HOUR },
  // The current password, when changing it from the Account center
  currentPasswordTriesPerAccount: { action: "password-current", limit: 5, windowMs: 15 * MINUTE },
  // Codes to confirm a new email address, asked for by one account. Each says whether another
  // account has the address, so this also stops anyone checking lots of addresses.
  emailChangesPerAccount: { action: "email-change", limit: 6, windowMs: HOUR },
  emailChangesPerAccountDaily: { action: "email-change-day", limit: 15, windowMs: DAY },
  // Coupon codes that didn't go on the cart, for one account, so codes can't be guessed
  couponTriesPerAccount: { action: "coupon-try", limit: 10, windowMs: 10 * MINUTE },
  couponTriesPerAccountDaily: { action: "coupon-try-day", limit: 30, windowMs: DAY },
  // Checking out: tries by one account, and orders it places. Bulk orders go through the orders inbox.
  checkoutsPerAccount: { action: "checkout", limit: 15, windowMs: 10 * MINUTE },
  ordersPerAccountDaily: { action: "order-day", limit: 10, windowMs: DAY },
  // Confirming an online payment from the payment window
  paymentChecksPerAccount: { action: "payment-check", limit: 30, windowMs: 10 * MINUTE },
  // Changing a placed order: its address, cancelling, asking for a return
  orderChangesPerAccount: { action: "order-change", limit: 30, windowMs: HOUR },
  // Changing the account's details and saved addresses
  accountEditsPerAccount: { action: "account-edit", limit: 60, windowMs: 10 * MINUTE },
  // Adding, changing or removing cart items, from one IP address
  cartChangesPerIp: { action: "cart-change", limit: 120, windowMs: MINUTE },
  // "Use current location": each one is a paid Google request
  locationSearchesPerIp: { action: "address-search", limit: 5, windowMs: MINUTE },
  locationSearchesPerIpDaily: { action: "address-search-day", limit: 100, windowMs: DAY },
  locationSearchesPerAccountDaily: { action: "address-search-account", limit: 30, windowMs: DAY },
  // Upload links for customers' designs
  designUploadsPerAccount: { action: "design-upload", limit: 40, windowMs: HOUR },
  designUploadsPerAccountDaily: { action: "design-upload-day", limit: 150, windowMs: DAY },
} satisfies Record<string, Limit>;

export type Limit = { action: string; limit: number; windowMs: number };

export type RateLimitResult =
  // giveBack un-counts the request, for one that turned out not to count, like a right code
  | { allowed: true; giveBack: () => Promise<void> }
  | { allowed: false; retryAfterSeconds: number };

// The records as the update below leaves them. Their ids are text, not the usual ObjectIds.
type RateLimitRecord = { _id: string; hits: Date[]; allowed: boolean; purgeAt: Date };

const records = () => RateLimitModel.collection as unknown as mongo.Collection<RateLimitRecord>;

// Counts one request for `key` (an IP address, account or email address) and says whether it's
// allowed: at most `limit` in any `windowMs`, counted over a sliding window. The check and the
// count are one atomic update in MongoDB, so requests arriving together can't slip past the
// limit, and every server instance shares the same count.
export async function takeRateLimit(action: string, key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
  await requireDatabase();
  const now = new Date();
  const id = `${action}:${key}`;
  const record = await records().findOneAndUpdate(
    { _id: id },
    [
      // Forgets requests older than the window
      {
        $set: {
          hits: { $filter: { input: { $ifNull: ["$hits", []] }, cond: { $gt: ["$$this", new Date(now.getTime() - windowMs)] } } },
        },
      },
      { $set: { allowed: { $lt: [{ $size: "$hits" }, limit] } } },
      // Only an allowed request counts, so waiting is enough to be let in again
      {
        $set: {
          hits: { $cond: ["$allowed", { $concatArrays: ["$hits", [now]] }, "$hits"] },
          purgeAt: new Date(now.getTime() + windowMs),
        },
      },
    ],
    { upsert: true, returnDocument: "after" },
  );

  if (record?.allowed) {
    return {
      allowed: true,
      giveBack: async () => {
        await records().updateOne({ _id: id }, { $pull: { hits: now } });
      },
    };
  }
  // The oldest request in the window is the next to leave it
  const oldest = record?.hits[0];
  const waitMs = oldest ? oldest.getTime() + windowMs - now.getTime() : windowMs;
  return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil(waitMs / 1000)) };
}

// Counts one request against several limits at once. When any of them is used up, none of
// them counts it, and the wait is the longest of those used up.
export async function takeRateLimits(checks: [Limit, string][]): Promise<RateLimitResult> {
  const results = await Promise.all(checks.map(([rule, key]) => takeRateLimit(rule.action, key, rule.limit, rule.windowMs)));
  const giveBackAll = async () => {
    await Promise.all(results.map((result) => (result.allowed ? result.giveBack() : undefined)));
  };
  const refused = results.filter((result) => !result.allowed);
  if (refused.length === 0) return { allowed: true, giveBack: giveBackAll };
  await giveBackAll();
  return { allowed: false, retryAfterSeconds: Math.max(...refused.map((result) => result.retryAfterSeconds)) };
}

// The visitor's network, for limits per IP address. An IPv6 address counts by its first half
// (its /64), which is what one home or phone is given, so changing the rest doesn't get round
// the limit. An IPv4 address written as IPv6 counts as itself.
export function ipKey(request: Request) {
  const ip = clientIp(request).replace(/%.*$/, "").slice(0, 64);
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip);
  if (mapped) return mapped[1];
  if (!ip.includes(":")) return ip;
  const [head, tail] = ip.split("::");
  const front = head ? head.split(":") : [];
  const back = tail ? tail.split(":") : [];
  const groups = tail === undefined ? front : [...front, ...Array(Math.max(0, 8 - front.length - back.length)).fill("0"), ...back];
  if (groups.length !== 8 || groups.some((group) => !/^[0-9a-f]{1,4}$/i.test(group))) return ip;
  return `${groups
    .slice(0, 4)
    .map((group) => parseInt(group, 16).toString(16))
    .join(":")}::/64`;
}

// Counts a request by the signed-in customer against per-account limits. Returns the answer to
// send when one is used up, saying `what` and how long to wait, or null to go ahead.
export async function accountLimit(rules: Limit[], userId: unknown, what: string): Promise<Response | null> {
  const limit = await takeRateLimits(rules.map((rule) => [rule, String(userId)]));
  if (limit.allowed) return null;
  return tooManyRequests(limit.retryAfterSeconds, `${what} Try again in ${waitText(limit.retryAfterSeconds)}.`);
}
