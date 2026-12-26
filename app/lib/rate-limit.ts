import "server-only";
import { createHash } from "node:crypto";
import type { mongo } from "mongoose";
import { cookies } from "next/headers";
import { requireDatabase } from "@/app/lib/db";
import { DEVICE_COOKIE, DEVICE_COOKIE_OPTIONS, isDeviceId, newDeviceId } from "@/app/lib/device-id";
import { clientIp, tooManyRequests, waitText } from "@/app/lib/http";
import { RateLimitModel } from "@/app/models/rate-limit";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

// Every limit on the site, in one place to tune: at most `limit` requests in any `windowMs`.
// Limits count per device (a browser, by its device cookie: see limitKeys) and per account or email
// address, so people who share a network (mobile networks in India put whole neighbourhoods behind
// one address) never use up each other's tries. The "...PerIp" limits are only a safety net against
// bots, set far above what a busy shared network ever asks for.
export const LIMITS = {
  // Emailing a code (lib/login-code.ts): 3 in 5 minutes and 6 a day, per device, per email address
  // and per signed-in account. Each resend to an address also waits twice as long as the one before.
  codeSendsPerDevice: { action: "code-send-device", limit: 3, windowMs: 5 * MINUTE },
  codeSendsPerDeviceDaily: { action: "code-send-device-day", limit: 6, windowMs: DAY },
  codeSendsPerEmail: { action: "code-send-email", limit: 3, windowMs: 5 * MINUTE },
  codeSendsPerEmailDaily: { action: "code-send-email-day", limit: 6, windowMs: DAY },
  codeSendsPerAccount: { action: "code-send-account", limit: 3, windowMs: 5 * MINUTE },
  codeSendsPerAccountDaily: { action: "code-send-account-day", limit: 6, windowMs: DAY },
  codeSendsPerIp: { action: "code-send-ip", limit: 30, windowMs: HOUR },
  // Entering a code, per device and per email address: 5 in half an hour (a right code is given
  // back). Each code also stops working after 5 wrong tries, and an address takes at most 10 wrong
  // codes a day, so guessing one would take hundreds of years.
  codeChecksPerDevice: { action: "code-check-device", limit: 5, windowMs: 30 * MINUTE },
  codeChecksPerEmail: { action: "code-check-email", limit: 5, windowMs: 30 * MINUTE },
  codeChecksPerIp: { action: "code-check-ip", limit: 60, windowMs: 30 * MINUTE },
  wrongCodesPerEmailDaily: { action: "code-wrong", limit: 10, windowMs: DAY },
  // Signing in with a password: tries from one device, and wrong passwords for one email address
  // (a right one is given back). Someone locked out can still reset their password with a code.
  passwordTriesPerDevice: { action: "password-try-device", limit: 10, windowMs: 10 * MINUTE },
  passwordTriesPerIp: { action: "password-try-ip", limit: 60, windowMs: 10 * MINUTE },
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
  // Adding, changing or removing cart items
  cartChangesPerDevice: { action: "cart-change-device", limit: 120, windowMs: MINUTE },
  cartChangesPerIp: { action: "cart-change-ip", limit: 600, windowMs: MINUTE },
  // "Use current location": each one is a paid Google request
  locationSearchesPerAccount: { action: "address-search-account-minute", limit: 5, windowMs: MINUTE },
  locationSearchesPerAccountDaily: { action: "address-search-account", limit: 30, windowMs: DAY },
  locationSearchesPerDeviceDaily: { action: "address-search-device", limit: 30, windowMs: DAY },
  locationSearchesPerIpDaily: { action: "address-search-ip", limit: 300, windowMs: DAY },
  // Giving, changing or taking away roles on the admin panel's Team page, per account
  teamChangesPerAccount: { action: "team-change", limit: 30, windowMs: HOUR },
  // Entering the code that accepts an invitation to the team, per account and per device, on top of the
  // 5 wrong tries each code allows
  teamInviteTriesPerAccount: { action: "team-invite-try", limit: 20, windowMs: HOUR },
  teamInviteTriesPerDevice: { action: "team-invite-try-device", limit: 20, windowMs: HOUR },
  // Upload links for customers' designs
  designUploadsPerAccount: { action: "design-upload", limit: 40, windowMs: HOUR },
  designUploadsPerAccountDaily: { action: "design-upload-day", limit: 150, windowMs: DAY },
  // Asking for, or calling off, an email when a sold-out size is back, per account
  restockAlertsPerAccount: { action: "restock-alert", limit: 30, windowMs: HOUR },
  // The checkout page noting a visit, per account
  checkoutVisitsPerAccount: { action: "checkout-visit", limit: 60, windowMs: HOUR },
} satisfies Record<string, Limit>;

export type Limit = { action: string; limit: number; windowMs: number };

// How much of a limit is left once a request is counted: requests still allowed in the window, and
// when the next one will be once none are (0 while some are left)
export type LimitLeft = { remaining: number; freeInSeconds: number };

export type RateLimitResult =
  // giveBack un-counts the request, for one that turned out not to count, like a right code
  | { allowed: true; giveBack: () => Promise<void>; left: LimitLeft }
  | { allowed: false; retryAfterSeconds: number };

// For several limits at once: left and refused list them in the order they were given
export type RateLimitsResult =
  | { allowed: true; giveBack: () => Promise<void>; left: LimitLeft[] }
  | { allowed: false; retryAfterSeconds: number; refused: Limit[] };

// The records as the update below leaves them. Their ids are text, not the usual ObjectIds.
type RateLimitRecord = { _id: string; hits: Date[]; allowed: boolean; purgeAt: Date };

const records = () => RateLimitModel.collection as unknown as mongo.Collection<RateLimitRecord>;

// Counts one request for `key` (a device, network, account or email address) and says whether it's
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
    const remaining = Math.max(0, limit - record.hits.length);
    const oldest = record.hits[0];
    return {
      allowed: true,
      giveBack: async () => {
        await records().updateOne({ _id: id }, { $pull: { hits: now } });
      },
      left: { remaining, freeInSeconds: remaining > 0 || !oldest ? 0 : Math.max(1, Math.ceil((oldest.getTime() + windowMs - now.getTime()) / 1000)) },
    };
  }
  // The oldest request in the window is the next to leave it
  const oldest = record?.hits[0];
  const waitMs = oldest ? oldest.getTime() + windowMs - now.getTime() : windowMs;
  return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil(waitMs / 1000)) };
}

// How much of a limit is left for `key`, without counting a request
export async function peekRateLimit(rule: Limit, key: string): Promise<LimitLeft> {
  await requireDatabase();
  const now = Date.now();
  const record = await records().findOne({ _id: `${rule.action}:${key}` }, { projection: { hits: 1 } });
  const hits = (record?.hits ?? []).filter((hit) => hit.getTime() > now - rule.windowMs);
  const remaining = Math.max(0, rule.limit - hits.length);
  const oldest = hits[0];
  return { remaining, freeInSeconds: remaining > 0 || !oldest ? 0 : Math.max(1, Math.ceil((oldest.getTime() + rule.windowMs - now) / 1000)) };
}

// Counts one request against several limits at once. When any of them is used up, none of
// them counts it, and the wait is the longest of those used up.
export async function takeRateLimits(checks: [Limit, string][]): Promise<RateLimitsResult> {
  const results = await Promise.all(checks.map(([rule, key]) => takeRateLimit(rule.action, key, rule.limit, rule.windowMs)));
  const giveBackAll = async () => {
    await Promise.all(results.map((result) => (result.allowed ? result.giveBack() : undefined)));
  };
  const waits = results.flatMap((result) => (result.allowed ? [] : [result.retryAfterSeconds]));
  if (waits.length === 0) {
    return { allowed: true, giveBack: giveBackAll, left: results.map((result) => (result.allowed ? result.left : { remaining: 0, freeInSeconds: 0 })) };
  }
  await giveBackAll();
  return { allowed: false, retryAfterSeconds: Math.max(...waits), refused: checks.filter((_, index) => !results[index].allowed).map(([rule]) => rule) };
}

// The keys a request's limits count by: its device, and its network for the safety-net limits.
// A device is a browser, by the random id in its device cookie (lib/device-id.ts), kept here only
// as a hash. A request without one (a first visit straight to the API, or a client that doesn't keep
// cookies) is given one for next time, and until then counts with the rest of its network.
export async function limitKeys(request: Request): Promise<{ device: string; network: string }> {
  const network = ipKey(request);
  const cookieStore = await cookies();
  const id = cookieStore.get(DEVICE_COOKIE)?.value;
  if (isDeviceId(id)) return { device: `d:${createHash("sha256").update(id).digest("hex").slice(0, 32)}`, network };
  cookieStore.set(DEVICE_COOKIE, newDeviceId(), DEVICE_COOKIE_OPTIONS);
  return { device: `ip:${network}`, network };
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
