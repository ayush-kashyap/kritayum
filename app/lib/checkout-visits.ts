import "server-only";
import type { Types } from "mongoose";
import { isDuplicateKeyError, requireDatabase } from "@/app/lib/db";
import { CheckoutVisitModel } from "@/app/models/checkout-visit";

// Who reached checkout, and how far they got: noted when a signed-in customer opens the checkout
// page, when they start paying online and when they order. For the admin panel's Insights.

const DAY_MS = 24 * 60 * 60 * 1000;
const KEEP_DAYS = 180;
// An order counts for a visit up to this long after it was last opened, as when a customer opens
// checkout just before midnight and orders after
const ORDER_COUNTS_FOR_MS = 2 * DAY_MS;

// Today in India, like "2026-12-27"
const indianDay = (at: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(at);

// Notes that the customer opened checkout with this cart: once a day, however often
export async function recordCheckoutVisit(userId: Types.ObjectId, cart: { pieces: number; total: number }) {
  await requireDatabase();
  const now = new Date();
  const update = {
    $set: { lastSeenAt: now, pieces: cart.pieces, total: cart.total },
    $setOnInsert: { startedAt: now, purgeAt: new Date(now.getTime() + KEEP_DAYS * DAY_MS) },
  };
  const filter = { user: userId, day: indianDay(now) };
  try {
    await CheckoutVisitModel.updateOne(filter, update, { upsert: true });
  } catch (error) {
    // Two at the same moment: the other made it, so this one changes it
    if (!isDuplicateKeyError(error)) throw error;
    await CheckoutVisitModel.updateOne(filter, update);
  }
}

// The customer's latest visit still without an order, as a filter
const openVisit = (userId: Types.ObjectId | string) => ({
  user: userId,
  orderedAt: { $exists: false },
  lastSeenAt: { $gt: new Date(Date.now() - ORDER_COUNTS_FOR_MS) },
});

// Notes on the customer's visit that they started paying online for this order. Never throws: a
// visit that can't be noted mustn't stop an order.
export async function noteCheckoutPayment(userId: Types.ObjectId | string, orderNumber: string) {
  try {
    await CheckoutVisitModel.findOneAndUpdate(
      openVisit(userId),
      { $set: { paymentStartedAt: new Date(), orderNumber } },
      { sort: { lastSeenAt: -1 } },
    );
  } catch (error) {
    console.error(`Couldn't note the payment started for order ${orderNumber} on its checkout visit:`, error);
  }
}

// Notes on the customer's visit that they placed this order (paid, for an online one): the visit its
// payment was started from, otherwise their latest open one. Never throws.
export async function noteCheckoutOrder(userId: Types.ObjectId | string, orderNumber: string) {
  try {
    const orderedAt = new Date();
    const paid = await CheckoutVisitModel.findOneAndUpdate({ user: userId, orderNumber, orderedAt: { $exists: false } }, { $set: { orderedAt } });
    if (!paid) await CheckoutVisitModel.findOneAndUpdate(openVisit(userId), { $set: { orderedAt, orderNumber } }, { sort: { lastSeenAt: -1 } });
  } catch (error) {
    console.error(`Couldn't note order ${orderNumber} on its checkout visit:`, error);
  }
}

// Called when an account is deleted
export async function deleteCheckoutVisits(userId: Types.ObjectId) {
  await CheckoutVisitModel.deleteMany({ user: userId });
}
