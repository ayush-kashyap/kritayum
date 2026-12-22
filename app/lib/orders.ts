import "server-only";
import { randomInt } from "node:crypto";
import type { Types } from "mongoose";
import type { AccountUser } from "@/app/lib/account-api";
import { removeFromAccountCart, type Cart } from "@/app/lib/cart";
import { isDuplicateKeyError, requireDatabase } from "@/app/lib/db";
import { emailOrderPlacedLater } from "@/app/lib/order-emails";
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
import { readReturns, type ProductReturns } from "@/app/lib/product-view";
import {
  createRazorpayOrder,
  isGenuinePayment,
  onlinePaymentsEnabled,
  paidPaymentFor,
  razorpayKeyId,
  RazorpayError,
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

const boughtItems = (order: OrderDocument) => order.items.map((item) => ({ productId: String(item.product), size: item.size }));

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

// What to answer for an order this checkout already made: the same order again, so pressing the
// button twice, or trying the payment again after closing Razorpay's window, makes no second order
function answerFor(order: OrderDocument) {
  if (order.status !== "awaiting-payment") return Promise.resolve<PlaceOrderResult>({ result: "placed", number: order.number });
  return paymentFor(order);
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
  const earlier = await OrderModel.findOne({ user: user._id, checkoutKey });
  if (earlier) return answerFor(earlier);

  if (cart.items.length === 0) return problem(409, "empty-cart", "Your cart is empty. Add something to place an order.");
  const address = user.addresses.find((saved) => String(saved._id) === addressId);
  if (!address) return problem(409, "address-gone", "That address was removed. Choose another delivery address.");
  if (cart.total !== expectedTotal) {
    return problem(409, "cart-changed", "Your cart changed since this page opened. Check the new total, then place your order.");
  }
  if (paymentMethod === "online" && !onlinePaymentsEnabled()) {
    return problem(400, "online-unavailable", "Paying online isn't available. Choose cash on delivery.");
  }

  const fields = {
    user: user._id,
    checkoutKey,
    items: cart.items.map((item) => ({
      product: item.productId,
      slug: item.slug,
      name: item.name,
      colour: item.colour ?? undefined,
      image: item.image ?? undefined,
      size: item.size,
      quantity: item.quantity,
      price: item.price,
      mrp: item.mrp,
      shippingFee: item.shippingFee,
      // null, not left out, when the product has no policy: left out means an order from before
      // policies were copied, which goes by the product's policy now
      returns: item.returns,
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
    total: cart.total,
    status: (paymentMethod === "cod" ? "placed" : "awaiting-payment") as OrderStatus,
    payment: { method: paymentMethod },
  };

  let order: OrderDocument | null = null;
  for (let attempt = 0; attempt < 5 && !order; attempt++) {
    try {
      order = await OrderModel.create({ ...fields, number: newOrderNumber() });
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
      // The same checkout at the same moment, such as a double click: answer with its order
      if (brokenIndex(error) === "checkoutKey") {
        const same = await OrderModel.findOne({ user: user._id, checkoutKey });
        if (same) return answerFor(same);
      }
      // Otherwise the number was taken: another goes
    }
  }
  if (!order) throw new Error("Couldn't find an unused order number");

  if (order.status === "placed") {
    await removeFromAccountCart(user._id, boughtItems(order));
    await emailOrderPlacedLater(order);
    return { result: "placed", number: order.number };
  }
  return paymentFor(order);
}

// Records the payment for an order paid online, found by Razorpay's order. Called when the checkout
// window confirms it, when Razorpay's webhook says so, or when the order is checked with Razorpay,
// so it may come more than once: only the first changes anything. Returns the order, or null when
// none has this Razorpay order.
export async function markOrderPaid(razorpayOrderId: string, paymentId: string) {
  await requireDatabase();
  const order = await OrderModel.findOneAndUpdate(
    { "payment.razorpayOrderId": razorpayOrderId, status: "awaiting-payment" },
    { $set: { status: "placed", "payment.razorpayPaymentId": paymentId, "payment.paidAt": new Date() } },
    { returnDocument: "after" },
  );
  if (order) {
    // Only the first call gets here, so the customer is emailed once
    await removeFromAccountCart(order.user, boughtItems(order));
    await emailOrderPlacedLater(order);
    return order;
  }
  return OrderModel.findOne({ "payment.razorpayOrderId": razorpayOrderId });
}

// Records a payment the checkout window reported, once Razorpay's signature on it checks out.
// Returns whether the order is now paid.
export async function confirmOnlinePayment(user: AccountUser, number: string, answer: { razorpayOrderId: string; paymentId: string; signature: unknown }) {
  await requireDatabase();
  const order = await OrderModel.findOne({ user: user._id, number });
  if (!order || order.payment.method !== "online") return "not-found" as const;
  if (order.status !== "awaiting-payment") return "paid" as const;
  if (order.payment.razorpayOrderId !== answer.razorpayOrderId || !isGenuinePayment(answer)) return "not-genuine" as const;
  await markOrderPaid(answer.razorpayOrderId, answer.paymentId);
  return "paid" as const;
}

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
        if (paymentId) await markOrderPaid(razorpayOrderId, paymentId);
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
};

export type OrderRequestRow = {
  product: unknown;
  size: string;
  kind: RequestKind;
  quantity: number;
  reason: RequestReason;
  details?: string | null;
  newSize?: string | null;
  status: RequestStatus;
  requestedAt: Date;
};

export type OrderRow = Pick<OrderDocument, "number" | "address" | "totalMrp" | "discount" | "subtotal" | "delivery" | "total"> & {
  status: PlacedStatus;
  createdAt: Date;
  payment: { method: PaymentMethod };
  items: OrderItemRow[];
  shippingWaived?: number | null;
  tracking?: Partial<Record<(typeof STEP_DATE_FIELDS)[keyof typeof STEP_DATE_FIELDS], Date | null>> | null;
  cancellation?: { at: Date; by: "customer" | "shop"; reason?: string | null; charge: number } | null;
  refund?: { amount: number; status: RefundStatus; refundedAt?: Date | null } | null;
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
  total: 1,
  tracking: 1,
  cancellation: 1,
  refund: 1,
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

const sameItem = (a: { product: unknown; size: string }, b: { product: unknown; size: string }) =>
  String(a.product) === String(b.product) && a.size === b.size;

// The request made for an item, if any
export function requestFor(requests: OrderRequestRow[] | undefined, item: { product: unknown; size: string }) {
  return requests?.find((request) => sameItem(request, item)) ?? null;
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
    image: item.image ?? null,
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
