import "server-only";
import type { Types } from "mongoose";
import { requireDatabase } from "@/app/lib/db";
import { STOCK_HOLD_MINUTES } from "@/app/lib/order-rules";
import { giveBackOrderStock, showStockNow } from "@/app/lib/stock-moves";
import { OrderModel } from "@/app/models/order";

// Stock held for orders being paid online. Checking out to pay online takes the order's pieces from
// the stock at once and holds them for STOCK_HOLD_MINUTES (see placeOrder in orders.ts). Paid in time,
// the order keeps them. Otherwise they go back: here, whenever the shop next looks at stock (the cart,
// checkout, product pages asking, the admin panel), since nothing runs on a timer.

export const holdEnds = (from = new Date()) => new Date(from.getTime() + STOCK_HOLD_MINUTES * 60 * 1000);

// An order still holding its pieces: waiting for its payment, its hold not given back
export const HOLDING = {
  status: "awaiting-payment",
  "payment.holdUntil": { $exists: true },
  "payment.holdReleasedAt": { $exists: false },
} as const;

// Gives back the pieces of one order still holding them, once however often it's called. extra is
// saved with the release, like replacedAt. Returns the products whose stock changed.
async function release(orderId: Types.ObjectId, now: Date, extra: Record<string, unknown> = {}) {
  const claimed = await OrderModel.updateOne({ _id: orderId, ...HOLDING }, { $set: { "payment.holdReleasedAt": now, ...extra } });
  if (claimed.modifiedCount === 0) return [];
  return giveBackOrderStock(orderId);
}

// How often one server gives back run-out holds at most, unless asked to now
const SWEEP_EVERY_MS = 10_000;
// The most holds given back at once; the rest go next time
const SWEEP_AT_MOST = 50;
let lastSweep = 0;

// Gives back the pieces of every hold that has run out. showStock: shows the products' new stock on
// their pages at once, only from a Route Handler (pages being made can't do that; they catch up
// within a minute). Returns the products whose stock changed.
export async function releaseExpiredHolds({ showStock = false, force = false }: { showStock?: boolean; force?: boolean } = {}) {
  const now = new Date();
  if (!force && now.getTime() - lastSweep < SWEEP_EVERY_MS) return [];
  lastSweep = now.getTime();
  await requireDatabase();
  const expired = await OrderModel.find({ ...HOLDING, "payment.holdUntil": { $lte: now } }, { _id: 1 })
    .sort({ "payment.holdUntil": 1 })
    .limit(SWEEP_AT_MOST)
    .lean();
  const changed: string[] = [];
  for (const order of expired) changed.push(...(await release(order._id, now)));
  if (showStock && changed.length > 0) showStockNow(changed);
  return changed;
}

// The customer is starting another checkout: their other orders waiting for payment are replaced by
// it. Any still holding pieces give them back, and a payment that still comes for one is refunded
// (see markOrderPaid in orders.ts). except: the order being checked out now. Returns the products
// whose stock changed.
export async function replaceOtherCheckouts(userId: Types.ObjectId | string, except?: Types.ObjectId) {
  await requireDatabase();
  const now = new Date();
  const others = {
    user: userId,
    status: "awaiting-payment" as const,
    "payment.replacedAt": { $exists: false },
    "payment.lateClaimedAt": { $exists: false },
    ...(except ? { _id: { $ne: except } } : {}),
  };
  const holding = await OrderModel.find({ ...others, ...HOLDING }, { _id: 1 }).lean();
  const changed: string[] = [];
  for (const order of holding) changed.push(...(await release(order._id, now, { "payment.replacedAt": now })));
  await OrderModel.updateMany(others, { $set: { "payment.replacedAt": now } });
  return changed;
}

// The pieces the customer's own orders hold while they pay, by "productId:size". Their cart counts
// them as theirs, so trying again or switching to cash on delivery isn't refused as sold out.
export async function heldFor(userId: Types.ObjectId | string) {
  await requireDatabase();
  const orders = await OrderModel.find({ user: userId, ...HOLDING }, { stockTaken: 1 }).lean();
  const held = new Map<string, number>();
  for (const order of orders) {
    for (const piece of order.stockTaken ?? []) {
      const key = `${String(piece.product)}:${piece.size}`;
      held.set(key, (held.get(key) ?? 0) + piece.quantity);
    }
  }
  return held;
}
