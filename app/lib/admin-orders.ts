import "server-only";
import { createHash } from "node:crypto";
import type { Types } from "mongoose";
import { requireDatabase } from "@/app/lib/db";
import { emailOrderStepLater, emailShopCancelledLater, type StepEmail } from "@/app/lib/order-emails";
import {
  ORDER_STEPS,
  STEP_DATE_FIELDS,
  type OrderStep,
  type OrderView,
  type PaymentMethod,
  type PlacedStatus,
  type RefundStatus,
} from "@/app/lib/order-rules";
import { currentProductsFor, PLACED, toOrderView, VIEW_FIELDS, type OrderRow } from "@/app/lib/orders";
import { hasShipment, type Shipment } from "@/app/lib/shipment";
import { emailBackInStockLater } from "@/app/lib/restock";
import { giveBackOrderStock, showStockNow } from "@/app/lib/stock-moves";
import { OrderModel } from "@/app/models/order";
import { UserModel } from "@/app/models/user";

// Orders as the admin panel lists them and moves them along. Orders still waiting for an online
// payment aren't orders yet, so they're left out, as in the shop.

export const PAGE_SIZE = 25;

export const ORDER_FILTERS = ["all", "placed", "packed", "shipped", "out-for-delivery", "delivered", "cancelled", "requests", "refunds"] as const;
export type OrderFilter = (typeof ORDER_FILTERS)[number];

const FILTER_QUERIES: Record<OrderFilter, Record<string, unknown>> = {
  all: { status: PLACED },
  placed: { status: "placed" },
  packed: { status: "packed" },
  shipped: { status: "shipped" },
  "out-for-delivery": { status: "out-for-delivery" },
  delivered: { status: "delivered" },
  cancelled: { status: "cancelled" },
  requests: { status: PLACED, "requests.0": { $exists: true } },
  refunds: { status: "cancelled", "refund.status": "due" },
};

export type AdminOrderRow = {
  number: string;
  placedAt: string;
  status: PlacedStatus;
  paymentMethod: PaymentMethod;
  total: number;
  count: number;
  // Who it's for, from the delivery address
  name: string;
  phone: string;
  // The account's email; null when the account was deleted
  email: string | null;
  requests: number;
  refundDue: boolean;
};

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Orders matching what was typed: the number, the customer's name, mobile number or email, or the
// coupon code used
async function searchQuery(search: string) {
  const words = escapeRegex(search);
  const code = search.replace(/\s+/g, "").toUpperCase();
  const digits = search.replace(/\D/g, "");
  const users = await UserModel.find({ $or: [{ email: { $regex: words, $options: "i" } }, { name: { $regex: words, $options: "i" } }] }, { _id: 1 })
    .limit(200)
    .lean();
  return {
    $or: [
      { number: { $regex: `^${words}`, $options: "i" } },
      ...(code ? [{ "coupon.code": code }] : []),
      { "address.fullName": { $regex: words, $options: "i" } },
      ...(code ? [{ "shipment.trackingNumber": { $regex: `^${escapeRegex(search.trim())}`, $options: "i" } }] : []),
      ...(digits.length >= 4 ? [{ "address.phone": { $regex: escapeRegex(digits.slice(-10)) } }] : []),
      ...(users.length > 0 ? [{ user: { $in: users.map((user) => user._id) } }] : []),
    ],
  };
}

type ListRow = {
  number: string;
  createdAt: Date;
  status: PlacedStatus;
  payment: { method: PaymentMethod };
  total: number;
  items: { quantity: number }[];
  address: { fullName: string; phone: string };
  user: Types.ObjectId;
  requests?: unknown[];
  refund?: { status: RefundStatus } | null;
};

export async function listAdminOrders({ search, filter, page }: { search: string; filter: OrderFilter; page: number }) {
  await requireDatabase();
  const query = search ? { $and: [FILTER_QUERIES[filter], await searchQuery(search)] } : FILTER_QUERIES[filter];
  const total = await OrderModel.countDocuments(query);
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const current = Math.min(page, pageCount);
  const rows = await OrderModel.find(query, {
    number: 1,
    createdAt: 1,
    status: 1,
    "payment.method": 1,
    total: 1,
    "items.quantity": 1,
    "address.fullName": 1,
    "address.phone": 1,
    user: 1,
    requests: 1,
    "refund.status": 1,
  })
    .sort({ createdAt: -1 })
    .skip((current - 1) * PAGE_SIZE)
    .limit(PAGE_SIZE)
    .lean<ListRow[]>();
  const users = await UserModel.find({ _id: { $in: rows.map((row) => row.user) } }, { email: 1 }).lean();
  const emails = new Map(users.map((user) => [String(user._id), user.email]));
  const orders: AdminOrderRow[] = rows.map((row) => ({
    number: row.number,
    placedAt: row.createdAt.toISOString(),
    status: row.status,
    paymentMethod: row.payment.method,
    total: row.total,
    count: row.items.reduce((sum, item) => sum + item.quantity, 0),
    name: row.address.fullName,
    phone: row.address.phone,
    email: emails.get(String(row.user)) ?? null,
    requests: row.requests?.length ?? 0,
    refundDue: row.refund?.status === "due",
  }));
  return { orders, total, page: current, pageCount };
}

// How many orders each filter has, for its chip
export async function countAdminOrders(): Promise<Record<OrderFilter, number>> {
  await requireDatabase();
  const [byStatus, requests, refunds] = await Promise.all([
    OrderModel.aggregate<{ _id: string; count: number }>([{ $match: { status: PLACED } }, { $group: { _id: "$status", count: { $sum: 1 } } }]),
    OrderModel.countDocuments(FILTER_QUERIES.requests),
    OrderModel.countDocuments(FILTER_QUERIES.refunds),
  ]);
  const counts = Object.fromEntries(ORDER_FILTERS.map((filter) => [filter, 0])) as Record<OrderFilter, number>;
  for (const { _id, count } of byStatus) {
    if (_id in counts) counts[_id as OrderFilter] = count;
    counts.all += count;
  }
  counts.requests = requests;
  counts.refunds = refunds;
  return counts;
}

export type AdminOrderView = OrderView & {
  customer: { name: string | null; email: string | null };
  payment: { razorpayOrderId: string | null; razorpayPaymentId: string | null; paidAt: string | null };
  confirmationEmailedAt: string | null;
};

type DetailRow = OrderRow & {
  user: Types.ObjectId;
  payment: { method: PaymentMethod; razorpayOrderId?: string | null; razorpayPaymentId?: string | null; paidAt?: Date | null };
  confirmationEmailedAt?: Date | null;
};

export async function findAdminOrder(number: string): Promise<AdminOrderView | null> {
  await requireDatabase();
  // The whole payment instead of just its method
  const fields = { ...Object.fromEntries(Object.entries(VIEW_FIELDS).filter(([field]) => field !== "payment.method")), payment: 1, user: 1, confirmationEmailedAt: 1 };
  const row = await OrderModel.findOne({ number, status: PLACED }, fields).lean<DetailRow>();
  if (!row) return null;
  const [current, user] = await Promise.all([currentProductsFor(row.items), UserModel.findById(row.user, { name: 1, email: 1 }).lean()]);
  return {
    ...toOrderView(row, current),
    customer: { name: user?.name ?? null, email: user?.email ?? null },
    payment: {
      razorpayOrderId: row.payment.razorpayOrderId ?? null,
      razorpayPaymentId: row.payment.razorpayPaymentId ?? null,
      paidAt: row.payment.paidAt?.toISOString() ?? null,
    },
    confirmationEmailedAt: row.confirmationEmailedAt?.toISOString() ?? null,
  };
}

export type AdminChange = { result: "done" } | { result: "problem"; status: number; reason: string; error: string };

const problem = (status: number, reason: string, error: string): AdminChange => ({ result: "problem", status, reason, error });
const CHANGED = problem(409, "status-changed", "This order changed since the page opened. Reload it and try again.");

// The steps the customer is emailed about when the shop moves their order forward to them
const EMAILED_STEPS = new Set<OrderStep>(["shipped", "out-for-delivery", "delivered"]);

// The shipment as saved: left out when there's nothing in it
const shipmentChange = (shipment: Shipment) =>
  hasShipment(shipment) ? { $set: { shipment: Object.fromEntries(Object.entries(shipment).filter(([, value]) => value)) } } : { $unset: { shipment: "" } };

// Moves an order to a step, forwards or back. Steps passed on the way get today's date if they had
// none; going back clears the later steps' dates. from is the status the page showed, so two people
// (or the customer cancelling) can't overwrite each other. shipment, given when it ships, saves the
// courier details with the move. Moving forward to shipped, out for delivery or delivered emails the
// customer about that step (only the last, when it skips steps).
export async function setOrderStatus(
  number: string,
  { from, to, shipment }: { from: OrderStep; to: OrderStep; shipment?: Shipment },
): Promise<AdminChange> {
  await requireDatabase();
  const order = await OrderModel.findOne({ number, status: PLACED }, { status: 1, tracking: 1 }).lean();
  if (!order) return problem(404, "not-found", "There's no order with that number.");
  if (order.status !== from) return CHANGED;
  if (from === to) return { result: "done" };

  const now = new Date();
  const target = ORDER_STEPS.indexOf(to);
  const set: Record<string, unknown> = { status: to };
  const unset: Record<string, ""> = {};
  if (shipment && target >= ORDER_STEPS.indexOf("shipped")) {
    const change = shipmentChange(shipment);
    if ("$set" in change) Object.assign(set, change.$set);
    else Object.assign(unset, change.$unset);
  }
  for (const [step, field] of Object.entries(STEP_DATE_FIELDS) as [OrderStep, string][]) {
    if (ORDER_STEPS.indexOf(step) <= target) {
      if (!order.tracking?.[field as keyof typeof order.tracking]) set[`tracking.${field}`] = now;
    } else {
      unset[`tracking.${field}`] = "";
    }
  }
  const saved = await OrderModel.updateOne(
    { _id: order._id, status: from },
    { $set: set, ...(Object.keys(unset).length > 0 ? { $unset: unset } : {}) },
  );
  if (saved.modifiedCount === 0) return CHANGED;
  if (target > ORDER_STEPS.indexOf(from) && EMAILED_STEPS.has(to)) {
    // Sent once for each time it reaches the step: its date is new each time
    const field = STEP_DATE_FIELDS[to as keyof typeof STEP_DATE_FIELDS];
    const reached = (order.tracking?.[field as keyof typeof order.tracking] as Date | undefined) ?? now;
    await emailOrderStepLater({ _id: order._id, number }, to as StepEmail, `${to}-${number}-${reached.getTime()}`);
  }
  return { result: "done" };
}

// Saves the courier details of an order not cancelled. notify emails them to the customer when the
// order is on its way (shipped or out for delivery); the same details are only emailed once.
export async function saveShipment(number: string, { shipment, notify }: { shipment: Shipment; notify: boolean }): Promise<AdminChange> {
  await requireDatabase();
  const order = await OrderModel.findOneAndUpdate({ number, status: { $in: [...ORDER_STEPS] } }, shipmentChange(shipment), {
    projection: { status: 1 },
  }).lean();
  if (!order) {
    const exists = await OrderModel.exists({ number, status: PLACED });
    return exists
      ? problem(409, "cancelled", "This order was cancelled, so its courier details can't change. Reload the page.")
      : problem(404, "not-found", "There's no order with that number.");
  }
  if (notify && hasShipment(shipment) && (order.status === "shipped" || order.status === "out-for-delivery")) {
    const details = createHash("sha256").update(JSON.stringify(shipment)).digest("base64url").slice(0, 16);
    await emailOrderStepLater({ _id: order._id, number }, "tracking", `tracking-${number}-${details}`);
  }
  return { result: "done" };
}

// The shop cancels an order before delivery, like when it can't be fulfilled: no charge, and an
// order paid online gets its whole total due back
export async function cancelOrderByShop(number: string, { from, reason }: { from: OrderStep; reason: string }): Promise<AdminChange> {
  await requireDatabase();
  const order = await OrderModel.findOne({ number, status: PLACED }, { status: 1, total: 1, "payment.method": 1 }).lean();
  if (!order) return problem(404, "not-found", "There's no order with that number.");
  if (order.status !== from) return CHANGED;
  if (order.status === "delivered") return problem(409, "delivered", "A delivered order can't be cancelled.");
  const refund = order.payment.method === "online" && order.total > 0 ? { amount: order.total, status: "due" as const } : undefined;
  const saved = await OrderModel.updateOne(
    { _id: order._id, status: from },
    {
      $set: {
        status: "cancelled",
        cancellation: { at: new Date(), by: "shop", reason: reason || undefined, charge: 0, statusBefore: from },
        ...(refund ? { refund } : {}),
      },
    },
  );
  if (saved.modifiedCount === 0) return CHANGED;
  // What it took from the stock goes back, and whoever was waiting for those sizes hears they're back
  const restocked = await giveBackOrderStock(order._id);
  showStockNow(restocked);
  await emailBackInStockLater(restocked);
  await emailShopCancelledLater({ _id: order._id, number });
  return { result: "done" };
}

// Notes that a cancelled order's refund was paid
export async function markRefunded(number: string): Promise<AdminChange> {
  await requireDatabase();
  const saved = await OrderModel.updateOne(
    { number, status: "cancelled", "refund.status": "due" },
    { $set: { "refund.status": "refunded", "refund.refundedAt": new Date() } },
  );
  if (saved.matchedCount === 0) return problem(409, "no-refund-due", "This order has no refund due. Reload the page.");
  return { result: "done" };
}
