import "server-only";
import { randomInt } from "node:crypto";
import type { Types } from "mongoose";
import type { AccountUser } from "@/app/lib/account-api";
import { removeFromAccountCart, type Cart } from "@/app/lib/cart";
import { isDuplicateKeyError, requireDatabase } from "@/app/lib/db";
import { emailOrderPlacedLater, emailShopCancelledLater } from "@/app/lib/order-emails";
import {
  ORDER_NUMBER_DIGITS,
  ORDER_NUMBER_PREFIX,
  PLACED_STATUSES,
  requestKindsFor,
  STEP_DATE_FIELDS,
  type OrderItemView,
  type OrderRequestView,
  type OrderStatus,
  type OrderStep,
  type OrderView,
  type PaymentMethod,
  type PlacedStatus,
  type RefundStatus,
  type RequestKind,
  type RequestReason,
  type RequestStatus,
} from "@/app/lib/order-rules";
import { readPrintSpot, type DesignView, type PrintArea } from "@/app/lib/custom-print";
import { imageKey, imageUrl, readReturns, type ProductReturns } from "@/app/lib/product-view";
import { readShipment } from "@/app/lib/shipment";
import { giveBackStock, showStockNow, stockRecord, takeStock, type StockPiece } from "@/app/lib/stock-moves";
import { HOLDING, holdEnds, releaseExpiredHolds, replaceOtherCheckouts } from "@/app/lib/stock-holds";
import { offersUsedUp } from "@/app/lib/coupons";
import { noteCheckoutOrder, noteCheckoutPayment } from "@/app/lib/checkout-visits";
import {
  createRazorpayOrder,
  isGenuinePayment,
  onlinePaymentsEnabled,
  paidPaymentFor,
  razorpayKeyId,
  RazorpayError,
  refundPayment,
} from "@/app/lib/razorpay";
import { OrderModel } from "@/app/models/order";
import { ProductModel } from "@/app/models/product";

type OrderDocument = InstanceType<typeof OrderModel>;

// What the checkout page needs to open Razorpay's window for an order
export type OnlinePayment = {
  keyId: string;
  razorpayOrderId: string;
  // In paise
  amount: number;
  currency: "INR";
};

export type PlaceOrderResult =
  // Placed: paid on delivery
  | { result: "placed"; number: string }
  // Waiting for the customer to pay in Razorpay's window
  | { result: "pay"; number: string; payment: OnlinePayment }
  | { result: "problem"; status: number; reason: string; error: string };

const problem = (status: number, reason: string, error: string): PlaceOrderResult => ({ result: "problem", status, reason, error });

// KYM and 8 random digits, like KYM48302917
function newOrderNumber() {
  let number = ORDER_NUMBER_PREFIX;
  for (let i = 0; i < ORDER_NUMBER_DIGITS; i++) number += String(randomInt(10));
  return number;
}

// Which unique index a duplicate-key error broke: "number" or "checkoutKey"
function brokenIndex(error: unknown) {
  const pattern = (error as { keyPattern?: Record<string, unknown> }).keyPattern ?? {};
  return "checkoutKey" in pattern ? "checkoutKey" : "number";
}

// The pieces an order bought, for the stock
const boughtPieces = (order: OrderDocument): StockPiece[] =>
  order.items.map((item) => ({ productId: String(item.product), size: item.size, quantity: item.quantity }));

const boughtItems = (order: OrderDocument) =>
  order.items.map((item) => ({ productId: String(item.product), size: item.size, design: item.design ? String(item.design.designId) : null }));

// A cart item's design as the order keeps it: each image by its key in the bucket, not its address
function orderDesign(design: DesignView) {
  return {
    designId: design.id,
    // spot: where the place was on the product's photo then, so the order's preview stays as it was bought
    prints: design.prints.map(({ area, key, name, width, height, price, spot }) => ({ area, key, name, width, height, price, spot: spot ?? undefined })),
    note: design.note || undefined,
    extra: design.extra,
  };
}

// Opens Razorpay's side of an order paid online, unless it already has one
async function paymentFor(order: OrderDocument): Promise<PlaceOrderResult> {
  if (!order.payment.razorpayOrderId) {
    if (!onlinePaymentsEnabled()) return problem(400, "online-unavailable", "Paying online isn't available. Choose cash on delivery.");
    try {
      const razorpayOrder = await createRazorpayOrder({ rupees: order.total, receipt: order.number });
      order.payment.razorpayOrderId = razorpayOrder.id;
      await order.save();
    } catch (error) {
      if (!(error instanceof RazorpayError)) throw error;
      console.error(`Couldn't start the online payment for order ${order.number}:`, error.message);
      return problem(
        502,
        "online-failed",
        "Paying online isn't working right now. Try again in a moment, or choose cash on delivery.",
      );
    }
  }
  return {
    result: "pay",
    number: order.number,
    payment: { keyId: razorpayKeyId(), razorpayOrderId: order.payment.razorpayOrderId!, amount: Math.round(order.total * 100), currency: "INR" },
  };
}

// What to say when a size has too few pieces left for an order
function shortProblem(name: string, short: StockPiece & { left: number }) {
  return problem(
    409,
    "not-enough-stock",
    short.left === 0
      ? `${name} just sold out in size ${short.size}. Check your cart, then place your order.`
      : `Only ${short.left} of ${name} in size ${short.size} ${short.left === 1 ? "is" : "are"} left now. Check your cart, then place your order.`,
  );
}

// Holds an order's pieces again as its payment window opens again: for another STOCK_HOLD_MINUTES
// when it still holds them; when they were given back (its hold ran out, or another checkout
// replaced it), taken again if they're still there and its offers weren't used up meanwhile. The
// customer's other checkouts are replaced by it. null when held, otherwise what to tell the customer.
async function holdAgain(order: OrderDocument): Promise<PlaceOrderResult | null> {
  const now = new Date();
  const extended = await OrderModel.updateOne({ _id: order._id, ...HOLDING }, { $set: { "payment.holdUntil": holdEnds(now) } });
  if (extended.modifiedCount === 1) {
    const changed = await replaceOtherCheckouts(order.user, order._id);
    if (changed.length > 0) showStockNow(changed);
    return null;
  }
  if (await offersUsedUp(order)) {
    return problem(409, "offers-used", "An offer on this order was used on another order since. Reload the page to see your cart now.");
  }
  const changed = await replaceOtherCheckouts(order.user, order._id);
  const result = await takeStock(boughtPieces(order));
  if ("short" in result) {
    if (changed.length > 0) showStockNow(changed);
    return shortProblem(order.items.find((item) => String(item.product) === result.short.productId)?.name ?? "An item", result.short);
  }
  const saved = await OrderModel.updateOne(
    {
      _id: order._id,
      status: "awaiting-payment",
      "payment.lateClaimedAt": { $exists: false },
      // Given back, or made before holds
      $or: [{ "payment.holdReleasedAt": { $exists: true } }, { "payment.holdUntil": { $exists: false } }],
    },
    { $set: { "payment.holdUntil": holdEnds(now), stockTaken: stockRecord(result.taken) }, $unset: { "payment.holdReleasedAt": "", "payment.replacedAt": "" } },
  );
  if (saved.modifiedCount === 0) {
    await giveBackStock(result.taken);
    if (changed.length > 0) showStockNow(changed);
    return problem(409, "status-changed", "This order changed just now. Reload the page and try again.");
  }
  showStockNow([...changed, ...result.taken.map((piece) => piece.productId)]);
  return null;
}

// What to answer for an order this checkout already made: the same order again, so pressing the
// button twice, or trying the payment again after closing Razorpay's window, makes no second order
async function answerFor(order: OrderDocument): Promise<PlaceOrderResult> {
  if (order.status === "cancelled") return problem(409, "cancelled", "This checkout was cancelled. Reload the page to check out again.");
  if (order.status !== "awaiting-payment") return { result: "placed", number: order.number };
  if (order.payment.lateClaimedAt) {
    return problem(409, "payment-arriving", "A payment for this order is being confirmed. Check your orders in a minute.");
  }
  return (await holdAgain(order)) ?? paymentFor(order);
}

// Places the customer's order for what's in their cart, delivered to one of their saved addresses.
// The prices are the shop's, read again now: expectedTotal is the total the checkout page showed, and
// if the cart has changed since, nothing is placed and the customer is asked to look again. With cash
// on delivery the order is placed at once; paying online it waits for the payment (see markOrderPaid).
export async function placeOrder({ user, cart, addressId, paymentMethod, expectedTotal, checkoutKey }: {
  user: AccountUser;
  cart: Cart;
  addressId: string;
  paymentMethod: PaymentMethod;
  expectedTotal: number;
  checkoutKey: string;
}): Promise<PlaceOrderResult> {
  await requireDatabase();
  await releaseExpiredHolds({ showStock: true });
  const earlier = await OrderModel.findOne({ user: user._id, checkoutKey });
  if (earlier) return answerFor(earlier);

  if (cart.items.length === 0) return problem(409, "empty-cart", "Your cart is empty. Add something to place an order.");
  const address = user.addresses.find((saved) => String(saved._id) === addressId);
  if (!address) return problem(409, "address-gone", "That address was removed. Choose another delivery address.");
  if (cart.total !== expectedTotal) {
    return problem(409, "cart-changed", "Your cart changed since this page opened. Check the new total, then place your order.");
  }
  const tooMany = cart.items.find((item) => item.stockProblem);
  if (tooMany) return problem(409, "not-enough-stock", `${tooMany.name}: ${tooMany.stockProblem}`);
  if (paymentMethod === "online" && !onlinePaymentsEnabled()) {
    return problem(400, "online-unavailable", "Paying online isn't available. Choose cash on delivery.");
  }
  // Razorpay takes ₹1 or more, so an order a coupon makes free has nothing to pay online
  if (paymentMethod === "online" && cart.total < 1) {
    return problem(400, "nothing-to-pay", "There's nothing to pay for this order. Choose cash on delivery to place it.");
  }
  // The coupon goes on the order only when it takes something off now; one that can't be used is
  // already left out of the total
  const coupon = cart.coupon;
  const usedCoupon =
    coupon?.id && coupon.kind && !coupon.problem && coupon.discount > 0
      ? { couponId: coupon.id, code: coupon.code, kind: coupon.kind, summary: coupon.summary, discount: coupon.discount }
      : undefined;

  // This checkout replaces the customer's others still waiting for payment, giving back what they
  // hold. Then the pieces are taken from the stock: for good with cash on delivery; paying online,
  // held for STOCK_HOLD_MINUTES while the customer pays (see markOrderPaid).
  const released = await replaceOtherCheckouts(user._id);
  if (released.length > 0) showStockNow(released);
  const result = await takeStock(cart.items.map((item) => ({ productId: item.productId, size: item.size, quantity: item.quantity })));
  if ("short" in result) {
    return shortProblem(cart.items.find((item) => item.productId === result.short.productId)?.name ?? "An item", result.short);
  }
  const taken = result.taken;

  const fields = {
    user: user._id,
    checkoutKey,
    items: cart.items.map((item) => ({
      product: item.productId,
      slug: item.slug,
      name: item.name,
      colour: item.colour ?? undefined,
      // The photo's key in the bucket (see imageKey in product-view.ts)
      image: (item.image && imageKey(item.image)) ?? undefined,
      size: item.size,
      quantity: item.quantity,
      price: item.price,
      mrp: item.mrp,
      shippingFee: item.shippingFee,
      // null, not left out, when the product has no policy: left out means an order from before
      // policies were copied, which goes by the product's policy now
      returns: item.returns,
      design: item.design ? orderDesign(item.design) : undefined,
    })),
    address: {
      fullName: address.fullName,
      phone: address.phone,
      line1: address.line1,
      line2: address.line2 ?? undefined,
      landmark: address.landmark ?? undefined,
      city: address.city,
      state: address.state,
      pincode: address.pincode,
    },
    totalMrp: cart.totalMrp,
    discount: cart.discount,
    subtotal: cart.subtotal,
    delivery: cart.delivery,
    shippingWaived: cart.shippingWaived > 0 ? cart.shippingWaived : undefined,
    coupon: usedCoupon,
    total: cart.total,
    status: (paymentMethod === "cod" ? "placed" : "awaiting-payment") as OrderStatus,
    payment: paymentMethod === "cod" ? { method: paymentMethod } : { method: paymentMethod, holdUntil: holdEnds() },
    stockTaken: stockRecord(taken),
  };

  let order: OrderDocument | null = null;
  try {
    for (let attempt = 0; attempt < 5 && !order; attempt++) {
      try {
        order = await OrderModel.create({ ...fields, number: newOrderNumber() });
      } catch (error) {
        if (!isDuplicateKeyError(error)) throw error;
        // The same checkout at the same moment, such as a double click: answer with its order, which
        // took its own pieces
        if (brokenIndex(error) === "checkoutKey") {
          const same = await OrderModel.findOne({ user: user._id, checkoutKey });
          if (same) {
            await giveBackStock(taken);
            return answerFor(same);
          }
        }
        // Otherwise the number was taken: another goes
      }
    }
    if (!order) throw new Error("Couldn't find an unused order number");
  } catch (error) {
    // No order, so the pieces go back
    await giveBackStock(taken);
    throw error;
  }
  // Another checkout by the customer at the same moment is replaced by this one
  const raced = await replaceOtherCheckouts(user._id, order._id);
  if (taken.length > 0 || raced.length > 0) showStockNow([...taken.map((piece) => piece.productId), ...raced]);

  if (order.status === "placed") {
    await removeFromAccountCart(user._id, boughtItems(order), order.coupon?.code ?? null);
    await emailOrderPlacedLater(order);
    await noteCheckoutOrder(user._id, order.number);
    return { result: "placed", number: order.number };
  }
  await noteCheckoutPayment(user._id, order.number);
  return paymentFor(order);
}

// What happens once an order paid online is placed: it leaves the cart, and the customer is emailed
async function afterPaid(order: OrderDocument) {
  await removeFromAccountCart(order.user, boughtItems(order), order.coupon?.code ?? null);
  await emailOrderPlacedLater(order);
  await noteCheckoutOrder(order.user, order.number);
}

// Why a payment that came after its order's hold can't be kept, as the customer is told
const LATE_REASONS = {
  replaced: "You checked out again after starting this payment, so this payment is being refunded.",
  offers: "Your payment came after your checkout ran out, and an offer on it had been used on another order since. Your money is being refunded.",
  "sold-out": "Your payment came after your checkout ran out, and some items sold out in the meantime. Your money is being refunded.",
} as const;

// A payment claimed this long ago and never finished (like a server stopping halfway) can be dealt
// with again
const LATE_CLAIM_STALE_MS = 10 * 60 * 1000;

// Sends an order's refund through Razorpay and notes it refunded. A failure is logged and the refund
// stays due, for the shop to send from the admin panel.
async function sendRefund(orderId: Types.ObjectId, paymentId: string, rupees: number, number: string) {
  try {
    const refund = await refundPayment(paymentId, { rupees, notes: { order: number } });
    await OrderModel.updateOne(
      { _id: orderId, "refund.status": "due" },
      { $set: { "refund.status": "refunded", "refund.refundedAt": new Date(), "refund.razorpayRefundId": refund.id } },
    );
  } catch (error) {
    if (!(error instanceof RazorpayError)) throw error;
    console.error(`Couldn't refund order ${number} through Razorpay, so it's left due:`, error.message);
  }
}

// A payment that came after the order's hold ran out (or after another checkout replaced it): the
// order is placed if its pieces are still there and its offers weren't used up meanwhile, otherwise
// cancelled with the payment refunded. The caller has claimed it (lateClaimedAt).
async function placeLatePayment(order: OrderDocument, { showStock }: { showStock: boolean }) {
  let reason: keyof typeof LATE_REASONS | null = order.payment.replacedAt ? "replaced" : (await offersUsedUp(order)) ? "offers" : null;
  let taken: StockPiece[] = [];
  if (!reason) {
    const result = await takeStock(boughtPieces(order));
    if ("short" in result) reason = "sold-out";
    else taken = result.taken;
  }
  if (!reason) {
    const placed = await OrderModel.findOneAndUpdate(
      { _id: order._id, status: "awaiting-payment" },
      { $set: { status: "placed", stockTaken: stockRecord(taken) }, $unset: { "payment.lateClaimedAt": "" } },
      { returnDocument: "after" },
    );
    if (!placed) {
      await giveBackStock(taken);
      return OrderModel.findById(order._id);
    }
    if (showStock && taken.length > 0) showStockNow(taken.map((piece) => piece.productId));
    await afterPaid(placed);
    return placed;
  }
  const cancelled = await OrderModel.findOneAndUpdate(
    { _id: order._id, status: "awaiting-payment" },
    {
      $set: {
        status: "cancelled",
        cancellation: { at: new Date(), by: "shop", reason: LATE_REASONS[reason], charge: 0, statusBefore: "awaiting-payment" },
        refund: { amount: order.total, status: "due" },
      },
      $unset: { "payment.lateClaimedAt": "" },
    },
    { returnDocument: "after" },
  );
  if (!cancelled) return OrderModel.findById(order._id);
  await sendRefund(cancelled._id, cancelled.payment.razorpayPaymentId!, cancelled.total, cancelled.number);
  await emailShopCancelledLater({ _id: cancelled._id, number: cancelled.number });
  return cancelled;
}

// A second payment for an order that already has one, like paying again from another device:
// refunded in full, once
async function refundExtraPayment(order: OrderDocument, paymentId: string) {
  const noted = await OrderModel.updateOne(
    { _id: order._id, "payment.razorpayPaymentId": { $ne: paymentId }, "payment.extraPayments.id": { $ne: paymentId } },
    { $push: { "payment.extraPayments": { id: paymentId, at: new Date() } } },
  );
  if (noted.modifiedCount === 0) return;
  try {
    const refund = await refundPayment(paymentId, { notes: { order: order.number, reason: "second payment" } });
    await OrderModel.updateOne(
      { _id: order._id, "payment.extraPayments.id": paymentId },
      { $set: { "payment.extraPayments.$.refundId": refund.id } },
    );
  } catch (error) {
    if (!(error instanceof RazorpayError)) throw error;
    console.error(`Couldn't refund payment ${paymentId}, a second payment for order ${order.number}. Refund it from Razorpay's dashboard:`, error.message);
  }
}

// Records the payment for an order paid online, found by Razorpay's order. Called when the checkout
// window confirms it, when Razorpay's webhook says so, or when the order is checked with Razorpay,
// so it may come more than once: only the first changes anything. Paid while it still holds its
// pieces, it's placed. Paid later, it's placed only if they're still there (see placeLatePayment).
// A different payment for an order already paid is refunded. Returns the order, or null when none
// has this Razorpay order. showStock: false while a page is being made, where product pages can't be
// refreshed (they catch up within a minute).
export async function markOrderPaid(razorpayOrderId: string, paymentId: string, { showStock = true }: { showStock?: boolean } = {}) {
  await requireDatabase();
  const now = new Date();
  const paid = { "payment.razorpayPaymentId": paymentId, "payment.paidAt": now };
  // In time: it still holds its pieces, so it keeps them. The hold being given back at the same
  // moment can't also happen: both change the order only while it's still holding.
  const order = await OrderModel.findOneAndUpdate(
    { "payment.razorpayOrderId": razorpayOrderId, ...HOLDING, "payment.lateClaimedAt": { $exists: false } },
    { $set: { status: "placed", ...paid } },
    { returnDocument: "after" },
  );
  if (order) {
    await afterPaid(order);
    return order;
  }
  const late = await OrderModel.findOneAndUpdate(
    {
      "payment.razorpayOrderId": razorpayOrderId,
      status: "awaiting-payment",
      $or: [{ "payment.lateClaimedAt": { $exists: false } }, { "payment.lateClaimedAt": { $lt: new Date(now.getTime() - LATE_CLAIM_STALE_MS) } }],
    },
    { $set: { "payment.lateClaimedAt": now, ...paid } },
    { returnDocument: "after" },
  );
  if (late) return placeLatePayment(late, { showStock });
  const existing = await OrderModel.findOne({ "payment.razorpayOrderId": razorpayOrderId });
  if (existing?.payment.razorpayPaymentId && existing.payment.razorpayPaymentId !== paymentId && existing.status !== "awaiting-payment") {
    await refundExtraPayment(existing, paymentId);
  }
  return existing;
}

// Records a payment the checkout window reported, once Razorpay's signature on it checks out.
// Returns whether the order is now paid.
export async function confirmOnlinePayment(user: AccountUser, number: string, answer: { razorpayOrderId: string; paymentId: string; signature: unknown }) {
  await requireDatabase();
  const order = await OrderModel.findOne({ user: user._id, number });
  if (!order || order.payment.method !== "online") return "not-found" as const;
  if (order.status !== "awaiting-payment") return order.status === "cancelled" ? refundedResult(order) : ("paid" as const);
  if (order.payment.razorpayOrderId !== answer.razorpayOrderId || !isGenuinePayment(answer)) return "not-genuine" as const;
  const after = await markOrderPaid(answer.razorpayOrderId, answer.paymentId);
  return after?.status === "cancelled" ? refundedResult(after) : ("paid" as const);
}

// A payment that came too late to keep (see placeLatePayment), with why
const refundedResult = (order: OrderDocument) => ({ refunded: order.cancellation?.reason ?? "This payment is being refunded." }) as const;

// How far back a customer's unpaid online orders are checked with Razorpay, and how many at most
const CHECK_PAYMENTS_FOR_MS = 3 * 24 * 60 * 60 * 1000;
const CHECK_AT_MOST = 5;

// Asks Razorpay about the customer's recent orders that are still waiting for their online payment,
// and records any that were paid. Covers a customer who paid and closed the page before it
// confirmed, when no webhook is set up. Razorpay being unreachable changes nothing.
export async function checkAwaitingPayments(userId: Types.ObjectId | string, number?: string) {
  if (!onlinePaymentsEnabled()) return;
  await requireDatabase();
  const waiting = await OrderModel.find(
    {
      user: userId,
      ...(number ? { number } : {}),
      status: "awaiting-payment",
      "payment.razorpayOrderId": { $type: "string" },
      createdAt: { $gt: new Date(Date.now() - CHECK_PAYMENTS_FOR_MS) },
    },
    { "payment.razorpayOrderId": 1 },
  )
    .sort({ createdAt: -1 })
    .limit(CHECK_AT_MOST)
    .lean();
  await Promise.all(
    waiting.map(async (order) => {
      const razorpayOrderId = order.payment.razorpayOrderId!;
      try {
        const paymentId = await paidPaymentFor(razorpayOrderId);
        if (paymentId) await markOrderPaid(razorpayOrderId, paymentId, { showStock: false });
      } catch (error) {
        if (!(error instanceof RazorpayError)) throw error;
        console.error(`Couldn't check the payment for Razorpay order ${razorpayOrderId}:`, error.message);
      }
    }),
  );
}

export type OrderItemRow = {
  product: unknown;
  slug: string;
  name: string;
  colour?: string | null;
  image?: string | null;
  size: string;
  quantity: number;
  price: number;
  mrp: number;
  shippingFee?: number | null;
  // Left out on orders placed before policies were copied; null when the product had none
  returns?: { policy: ProductReturns["policy"]; days?: number | null; note?: string | null } | null;
  // For a custom print
  design?: OrderDesignRow | null;
};

export type OrderDesignRow = {
  designId: unknown;
  // url: only on orders placed before images were saved as keys
  // spot: left out on orders placed before previews, or when the place wasn't marked on a photo
  prints: { area: string; key: string; url?: string | null; name: string; width: number; height: number; price: number; spot?: unknown }[];
  note?: string | null;
  extra: number;
};

export type OrderRequestRow = {
  product: unknown;
  size: string;
  // For a custom print, its design's id
  design?: unknown;
  kind: RequestKind;
  quantity: number;
  reason: RequestReason;
  details?: string | null;
  newSize?: string | null;
  status: RequestStatus;
  requestedAt: Date;
  note?: string | null;
  updatedAt?: Date | null;
  refund?: { amount: number; status: RefundStatus; refundedAt?: Date | null; razorpayRefundId?: string | null } | null;
};

export type OrderRow = Pick<OrderDocument, "number" | "address" | "totalMrp" | "discount" | "subtotal" | "delivery" | "total"> & {
  status: PlacedStatus;
  createdAt: Date;
  payment: { method: PaymentMethod };
  items: OrderItemRow[];
  shippingWaived?: number | null;
  // Left out when the order used no coupon
  coupon?: { code: string; summary: string; discount: number } | null;
  tracking?: Partial<Record<(typeof STEP_DATE_FIELDS)[keyof typeof STEP_DATE_FIELDS], Date | null>> | null;
  cancellation?: { at: Date; by: "customer" | "shop"; reason?: string | null; charge: number } | null;
  refund?: { amount: number; status: RefundStatus; refundedAt?: Date | null } | null;
  shipment?: { courier?: string | null; trackingNumber?: string | null; trackingUrl?: string | null } | null;
  addressChangedAt?: Date | null;
  // Left out on orders placed before requests
  requests?: OrderRequestRow[];
};

export const VIEW_FIELDS = {
  number: 1,
  status: 1,
  createdAt: 1,
  "payment.method": 1,
  items: 1,
  address: 1,
  totalMrp: 1,
  discount: 1,
  subtotal: 1,
  delivery: 1,
  shippingWaived: 1,
  "coupon.code": 1,
  "coupon.summary": 1,
  "coupon.discount": 1,
  total: 1,
  tracking: 1,
  cancellation: 1,
  refund: 1,
  shipment: 1,
  addressChangedAt: 1,
  requests: 1,
};

// Orders customers see: every one that was placed
export const PLACED = { $in: [...PLACED_STATUSES] };

// When each step was reached; placed is when the order was placed
export function stepDates(row: Pick<OrderRow, "createdAt" | "tracking">): Partial<Record<OrderStep, string>> {
  const dates: Partial<Record<OrderStep, string>> = { placed: row.createdAt.toISOString() };
  for (const [step, field] of Object.entries(STEP_DATE_FIELDS) as [Exclude<OrderStep, "placed">, (typeof STEP_DATE_FIELDS)[keyof typeof STEP_DATE_FIELDS]][]) {
    const at = row.tracking?.[field];
    if (at) dates[step] = at.toISOString();
  }
  return dates;
}

const DAY_MS = 24 * 60 * 60 * 1000;

// The last moment an item can be sent back: its policy's days from delivery. null before delivery,
// or when it can't be sent back.
export function returnDeadline(deliveredAt: Date | null | undefined, returns: ProductReturns | null) {
  if (!deliveredAt || !returns?.days || requestKindsFor(returns).length === 0) return null;
  return new Date(deliveredAt.getTime() + returns.days * DAY_MS);
}

// The design's id of an item, or null for a plain piece
export const itemDesignId = (item: Pick<OrderItemRow, "design">) => (item.design ? String(item.design.designId) : null);

// The request made for an item, if any: for the same product, size and design
export function requestFor(requests: OrderRequestRow[] | undefined, item: Pick<OrderItemRow, "product" | "size" | "design">) {
  const design = itemDesignId(item);
  return (
    requests?.find(
      (request) =>
        String(request.product) === String(item.product) && request.size === item.size && (request.design ? String(request.design) : null) === design,
    ) ?? null
  );
}

// An item's design as order pages show it
export function toOrderDesignView(design: OrderDesignRow | null | undefined): DesignView | null {
  if (!design) return null;
  return {
    id: String(design.designId),
    prints: design.prints.map(({ area, key, name, width, height, price, spot }) => ({
      area: area as PrintArea,
      key,
      url: imageUrl(key) ?? "",
      name,
      width,
      height,
      price,
      spot: readPrintSpot(spot),
    })),
    note: design.note ?? "",
    extra: design.extra,
  };
}

function toRequestView(request: OrderRequestRow): OrderRequestView {
  return {
    kind: request.kind,
    quantity: request.quantity,
    reason: request.reason,
    details: request.details ?? "",
    newSize: request.newSize ?? null,
    status: request.status,
    requestedAt: request.requestedAt.toISOString(),
    note: request.note ?? "",
    updatedAt: request.updatedAt?.toISOString() ?? null,
    refund: request.refund
      ? { amount: request.refund.amount, status: request.refund.status, refundedAt: request.refund.refundedAt?.toISOString() ?? null }
      : null,
  };
}

// The products of an order's items as they are now, for the return policy of items ordered before
// policies were copied, and the sizes a replacement can come in. Deleted products are missing.
export async function currentProductsFor(items: { product: unknown }[]) {
  await requireDatabase();
  const rows = await ProductModel.find(
    { _id: { $in: [...new Set(items.map((item) => String(item.product)))] } },
    { sizes: 1, returnPolicy: 1, returnDays: 1, returnNote: 1 },
  ).lean();
  return new Map(rows.map((row) => [String(row._id), row]));
}

type CurrentProducts = Awaited<ReturnType<typeof currentProductsFor>>;

// An item's return policy: the one copied when it was ordered, or for an order placed before
// policies were copied, the product's policy now
export function itemReturns(item: OrderItemRow, current: CurrentProducts | null): ProductReturns | null {
  if (item.returns === undefined) {
    const product = current?.get(String(item.product));
    return product ? readReturns(product) : null;
  }
  return item.returns ? readReturns({ returnPolicy: item.returns.policy, returnDays: item.returns.days, returnNote: item.returns.note }) : null;
}

// The sizes a replacement can come in: the product's sizes now, or the size bought when it's gone
export function replacementSizes(item: OrderItemRow, current: CurrentProducts | null) {
  return current?.get(String(item.product))?.sizes ?? [item.size];
}

function toItemView(item: OrderItemRow, row: OrderRow, current: CurrentProducts | null, now: Date): OrderItemView {
  const request = requestFor(row.requests, item);
  const returns = itemReturns(item, current);
  const until = row.status === "delivered" ? returnDeadline(row.tracking?.deliveredAt, returns) : null;
  return {
    productId: String(item.product),
    slug: item.slug,
    name: item.name,
    colour: item.colour ?? null,
    image: imageUrl(item.image),
    size: item.size,
    quantity: item.quantity,
    price: item.price,
    mrp: item.mrp,
    shippingFee: item.shippingFee ?? 0,
    returns,
    request: request && toRequestView(request),
    replacementSizes: replacementSizes(item, current),
    returnUntil: until?.toISOString() ?? null,
    requestKinds: until && now <= until && !request ? requestKindsFor(returns) : [],
    design: toOrderDesignView(item.design),
  };
}

// current: the items' products now, for the order's own page; the order list goes without
export function toOrderView(row: OrderRow, current: CurrentProducts | null = null, now = new Date()): OrderView {
  return {
    number: row.number,
    placedAt: row.createdAt.toISOString(),
    status: row.status,
    stepDates: stepDates(row),
    addressChangedAt: row.addressChangedAt?.toISOString() ?? null,
    cancellation: row.cancellation
      ? { at: row.cancellation.at.toISOString(), by: row.cancellation.by, reason: row.cancellation.reason ?? "", charge: row.cancellation.charge ?? 0 }
      : null,
    refund: row.refund ? { amount: row.refund.amount, status: row.refund.status, refundedAt: row.refund.refundedAt?.toISOString() ?? null } : null,
    shipment: readShipment(row.shipment),
    paymentMethod: row.payment.method,
    items: row.items.map((item) => toItemView(item, row, current, now)),
    address: {
      fullName: row.address.fullName,
      phone: row.address.phone,
      line1: row.address.line1,
      line2: row.address.line2 ?? null,
      landmark: row.address.landmark ?? null,
      city: row.address.city,
      state: row.address.state,
      pincode: row.address.pincode,
    },
    count: row.items.reduce((total, item) => total + item.quantity, 0),
    totalMrp: row.totalMrp,
    discount: row.discount,
    subtotal: row.subtotal,
    delivery: row.delivery,
    shippingWaived: row.shippingWaived ?? 0,
    coupon: row.coupon ? { code: row.coupon.code, summary: row.coupon.summary, discount: row.coupon.discount } : null,
    total: row.total,
  };
}

// How many orders the order list shows, newest first
const LISTED_ORDERS = 50;

// The customer's placed orders, newest first. Orders still waiting for an online payment aren't
// orders yet, so they're left out.
export async function listOrders(userId: Types.ObjectId | string): Promise<OrderView[]> {
  await requireDatabase();
  const rows = await OrderModel.find({ user: userId, status: PLACED }, VIEW_FIELDS)
    .sort({ createdAt: -1 })
    .limit(LISTED_ORDERS)
    .lean<OrderRow[]>();
  return rows.map((row) => toOrderView(row));
}

// One of the customer's placed orders, or null when they have none with this number. With what its
// page needs to ask for a return or replacement.
export async function findOrder(userId: Types.ObjectId | string, number: string): Promise<OrderView | null> {
  await requireDatabase();
  const row = await OrderModel.findOne({ user: userId, number, status: PLACED }, VIEW_FIELDS).lean<OrderRow>();
  return row ? toOrderView(row, await currentProductsFor(row.items)) : null;
}

// How many orders the customer has placed, for the privacy center
export async function countOrders(userId: Types.ObjectId | string) {
  await requireDatabase();
  return OrderModel.countDocuments({ user: userId, status: PLACED });
}
