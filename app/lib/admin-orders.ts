import "server-only";
import { createHash } from "node:crypto";
import type { Types } from "mongoose";
import { requireDatabase } from "@/app/lib/db";
import { emailOrderStepLater, emailRefundSentLater, emailRequestUpdateLater, emailShopCancelledLater, type StepEmail } from "@/app/lib/order-emails";
import {
  ORDER_STATUS_NAMES,
  ORDER_STEPS,
  STEP_DATE_FIELDS,
  OPEN_REQUEST_STATUSES,
  REQUEST_NOTE_MAX,
  type OrderStatus,
  type OrderStep,
  type OrderView,
  type PaymentMethod,
  type RefundStatus,
  type RequestKind,
  type RequestStatus,
} from "@/app/lib/order-rules";
import {
  currentProductsFor,
  itemDesignId,
  markOrderPaid,
  PLACED,
  requestFor,
  toOrderView,
  VIEW_FIELDS,
  type OrderItemRow,
  type OrderRequestRow,
  type OrderRow,
} from "@/app/lib/orders";
import { formatRupees } from "@/app/lib/cart-rules";
import { paidPaymentFor, RazorpayError, refundPayment } from "@/app/lib/razorpay";
import { hasShipment, type Shipment } from "@/app/lib/shipment";
import { giveBackOrderStock, parcelWasOut, showStockNow } from "@/app/lib/stock-moves";
import { OrderModel } from "@/app/models/order";
import { UserModel } from "@/app/models/user";

// Orders as the admin panel lists them and moves them along. Orders still waiting for an online
// payment aren't orders yet: they're only under the Unpaid filter, to check a payment that never
// reached the shop.

export const PAGE_SIZE = 25;

export const ORDER_FILTERS = [
  "all",
  "placed",
  "packed",
  "shipped",
  "out-for-delivery",
  "delivered",
  "cancelled",
  "requests",
  "refunds",
  "returning",
  "unpaid",
] as const;
export type OrderFilter = (typeof ORDER_FILTERS)[number];

const FILTER_QUERIES: Record<OrderFilter, Record<string, unknown>> = {
  all: { status: PLACED },
  placed: { status: "placed" },
  packed: { status: "packed" },
  shipped: { status: "shipped" },
  "out-for-delivery": { status: "out-for-delivery" },
  delivered: { status: "delivered" },
  cancelled: { status: "cancelled" },
  // Returns and replacements the shop still has to act on
  requests: { status: PLACED, requests: { $elemMatch: { status: { $in: OPEN_REQUEST_STATUSES } } } },
  refunds: {
    $or: [
      { status: "cancelled", "refund.status": "due" },
      { status: PLACED, "requests.refund.status": "due" },
    ],
  },
  // Cancelled on the way: the parcel is coming back to the shop
  returning: { status: "cancelled", awaitingParcelBack: true },
  unpaid: { status: "awaiting-payment" },
};

export type AdminOrderRow = {
  number: string;
  placedAt: string;
  status: OrderStatus;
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
  status: OrderStatus;
  payment: { method: PaymentMethod };
  total: number;
  items: { quantity: number }[];
  address: { fullName: string; phone: string };
  user: Types.ObjectId;
  requests?: { status: RequestStatus; refund?: { status: RefundStatus } | null }[];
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
    "requests.status": 1,
    "requests.refund.status": 1,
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
    requests: row.requests?.filter((request) => OPEN_REQUEST_STATUSES.includes(request.status)).length ?? 0,
    refundDue: row.refund?.status === "due" || Boolean(row.requests?.some((request) => request.refund?.status === "due")),
  }));
  return { orders, total, page: current, pageCount };
}

// How many orders each filter has, for its chip
export async function countAdminOrders(): Promise<Record<OrderFilter, number>> {
  await requireDatabase();
  const [byStatus, requests, refunds, returning, unpaid] = await Promise.all([
    OrderModel.aggregate<{ _id: string; count: number }>([{ $match: { status: PLACED } }, { $group: { _id: "$status", count: { $sum: 1 } } }]),
    OrderModel.countDocuments(FILTER_QUERIES.requests),
    OrderModel.countDocuments(FILTER_QUERIES.refunds),
    OrderModel.countDocuments(FILTER_QUERIES.returning),
    OrderModel.countDocuments(FILTER_QUERIES.unpaid),
  ]);
  const counts = Object.fromEntries(ORDER_FILTERS.map((filter) => [filter, 0])) as Record<OrderFilter, number>;
  for (const { _id, count } of byStatus) {
    if (_id in counts) counts[_id as OrderFilter] = count;
    counts.all += count;
  }
  counts.requests = requests;
  counts.refunds = refunds;
  counts.returning = returning;
  counts.unpaid = unpaid;
  return counts;
}

export type AdminOrderView = OrderView & {
  customer: { name: string | null; email: string | null };
  // Cancelled on its way: its parcel is coming back to the shop
  awaitingParcelBack: boolean;
  payment: { razorpayOrderId: string | null; razorpayPaymentId: string | null; paidAt: string | null };
  confirmationEmailedAt: string | null;
  // What the team changed, newest first
  history: { at: string; name: string; action: string }[];
};

type DetailRow = OrderRow & {
  user: Types.ObjectId;
  awaitingParcelBack?: boolean | null;
  history?: { at: Date; name?: string | null; action: string }[] | null;
  payment: { method: PaymentMethod; razorpayOrderId?: string | null; razorpayPaymentId?: string | null; paidAt?: Date | null };
  confirmationEmailedAt?: Date | null;
};

export async function findAdminOrder(number: string): Promise<AdminOrderView | null> {
  await requireDatabase();
  // The whole payment instead of just its method
  const fields = {
    ...Object.fromEntries(Object.entries(VIEW_FIELDS).filter(([field]) => field !== "payment.method")),
    payment: 1,
    user: 1,
    confirmationEmailedAt: 1,
    awaitingParcelBack: 1,
    history: 1,
  };
  const row = await OrderModel.findOne({ number, status: PLACED }, fields).lean<DetailRow>();
  if (!row) return null;
  const [current, user] = await Promise.all([currentProductsFor(row.items), UserModel.findById(row.user, { name: 1, email: 1 }).lean()]);
  return {
    ...toOrderView(row, current),
    customer: { name: user?.name ?? null, email: user?.email ?? null },
    awaitingParcelBack: Boolean(row.awaitingParcelBack),
    payment: {
      razorpayOrderId: row.payment.razorpayOrderId ?? null,
      razorpayPaymentId: row.payment.razorpayPaymentId ?? null,
      paidAt: row.payment.paidAt?.toISOString() ?? null,
    },
    confirmationEmailedAt: row.confirmationEmailedAt?.toISOString() ?? null,
    history: (row.history ?? [])
      .map((entry) => ({ at: entry.at.toISOString(), name: entry.name || "Someone on the team", action: entry.action }))
      .reverse(),
  };
}

// Who on the team made a change, for the order's history
export type Actor = { _id: Types.ObjectId; name?: string | null };

// The most changes an order's history keeps: the latest
const HISTORY_KEPT = 100;

// Notes on the order who on the team changed it, and how. The change is already saved, so a failure
// here is only logged.
async function recordChange(order: Types.ObjectId, by: Actor, action: string) {
  try {
    await OrderModel.updateOne(
      { _id: order },
      { $push: { history: { $each: [{ at: new Date(), by: by._id, name: by.name?.trim() || undefined, action }], $slice: -HISTORY_KEPT } } },
    );
  } catch (error) {
    console.error("Couldn't note a change in the order's history:", error);
  }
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
  by: Actor,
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
  await recordChange(order._id, by, `Moved from ${ORDER_STATUS_NAMES[from]} to ${ORDER_STATUS_NAMES[to]}`);
  if (target > ORDER_STEPS.indexOf(from) && EMAILED_STEPS.has(to)) {
    // Sent once for each step, so moving an order back and forward again doesn't email it twice
    await emailOrderStepLater({ _id: order._id, number }, to as StepEmail, `${to}-${number}`);
  }
  return { result: "done" };
}

// Moves the orders among numbers that are still placed on to packed, as after printing their
// receipts. Answers how many moved.
export async function markPacked(numbers: string[], by: Actor) {
  let packed = 0;
  for (const number of numbers) {
    if ((await setOrderStatus(number, { from: "placed", to: "packed" }, by)).result === "done") packed += 1;
  }
  return packed;
}

// Saves the courier details of an order not cancelled. notify emails them to the customer when the
// order is on its way (shipped or out for delivery); the same details are only emailed once.
export async function saveShipment(number: string, { shipment, notify }: { shipment: Shipment; notify: boolean }, by: Actor): Promise<AdminChange> {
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
  const emailing = notify && hasShipment(shipment) && (order.status === "shipped" || order.status === "out-for-delivery");
  await recordChange(
    order._id,
    by,
    hasShipment(shipment) ? `Saved the courier details${emailing ? " and emailed them" : ""}` : "Cleared the courier details",
  );
  if (emailing) {
    const details = createHash("sha256").update(JSON.stringify(shipment)).digest("base64url").slice(0, 16);
    await emailOrderStepLater({ _id: order._id, number }, "tracking", `tracking-${number}-${details}`);
  }
  return { result: "done" };
}

// The shop cancels an order before delivery, like when it can't be fulfilled: no charge, and an
// order paid online gets its whole total due back
export async function cancelOrderByShop(number: string, { from, reason }: { from: OrderStep; reason: string }, by: Actor): Promise<AdminChange> {
  await requireDatabase();
  const order = await OrderModel.findOne({ number, status: PLACED }, { status: 1, total: 1, "payment.method": 1 }).lean();
  if (!order) return problem(404, "not-found", "There's no order with that number.");
  if (order.status !== from) return CHANGED;
  if (order.status === "delivered") return problem(409, "delivered", "A delivered order can't be cancelled.");
  const refund = order.payment.method === "online" && order.total > 0 ? { amount: order.total, status: "due" as const } : undefined;
  // Already with the courier: its pieces go back once the parcel is back with the shop
  const parcelOut = parcelWasOut(from);
  const saved = await OrderModel.updateOne(
    { _id: order._id, status: from },
    {
      $set: {
        status: "cancelled",
        cancellation: { at: new Date(), by: "shop", reason: reason || undefined, charge: 0, statusBefore: from },
        ...(refund ? { refund } : {}),
        ...(parcelOut ? { awaitingParcelBack: true } : {}),
      },
    },
  );
  if (saved.modifiedCount === 0) return CHANGED;
  await recordChange(order._id, by, reason ? `Cancelled: ${reason}` : "Cancelled");
  // What it took from the stock goes back, unless it's still with the courier
  if (!parcelOut) showStockNow(await giveBackOrderStock(order._id));
  await emailShopCancelledLater({ _id: order._id, number });
  return { result: "done" };
}

// Notes that the parcel of an order cancelled on its way is back with the shop: its pieces go back
// to the stock
export async function receiveParcel(number: string, by: Actor): Promise<AdminChange> {
  await requireDatabase();
  const order = await OrderModel.findOneAndUpdate(
    { number, status: "cancelled", awaitingParcelBack: true },
    { $unset: { awaitingParcelBack: "" } },
    { projection: { _id: 1 } },
  ).lean();
  if (!order) return problem(409, "not-awaited", "This order isn't waiting for its parcel. Reload the page.");
  await recordChange(order._id, by, "Parcel received back");
  showStockNow(await giveBackOrderStock(order._id));
  return { result: "done" };
}

// How a refund is paid: through Razorpay, back to what the customer paid with (orders paid online),
// or noted as sent some other way, like a bank transfer
export type RefundVia = "razorpay" | "manual";

// Sends a refund through Razorpay; the problem to show when it can't go
async function razorpayRefund(order: { number: string; payment: { method: PaymentMethod; razorpayPaymentId?: string | null } }, amount: number) {
  if (order.payment.method !== "online" || !order.payment.razorpayPaymentId) {
    return { problem: problem(409, "not-online", "This order wasn't paid online. Send the money another way, then mark it refunded.") };
  }
  try {
    return { id: (await refundPayment(order.payment.razorpayPaymentId, { rupees: amount, notes: { order: order.number } })).id };
  } catch (error) {
    if (!(error instanceof RazorpayError)) throw error;
    console.error(`Couldn't refund order ${order.number} through Razorpay:`, error.message);
    return { problem: problem(502, "razorpay-failed", `Razorpay didn't send it: ${error.message.replace(/^Razorpay answered \d+: /, "")}`) };
  }
}

// How a refund paid shows in the order's history
const refundAction = (amount: number, via: RefundVia, what = "") =>
  via === "razorpay" ? `Refunded ${formatRupees(amount)}${what} through Razorpay` : `Marked ${formatRupees(amount)}${what} as refunded`;

// Pays a cancelled order's refund: through Razorpay, or noted as sent some other way
export async function markRefunded(number: string, via: RefundVia, by: Actor): Promise<AdminChange> {
  await requireDatabase();
  const order = await OrderModel.findOne(
    { number, status: "cancelled", "refund.status": "due" },
    { number: 1, user: 1, payment: 1, refund: 1 },
  ).lean();
  if (!order?.refund) return problem(409, "no-refund-due", "This order has no refund due. Reload the page.");
  let refundId: string | undefined;
  if (via === "razorpay") {
    const sent = await razorpayRefund(order, order.refund.amount);
    if ("problem" in sent) return sent.problem!;
    refundId = sent.id;
  }
  const saved = await OrderModel.updateOne(
    { _id: order._id, "refund.status": "due" },
    { $set: { "refund.status": "refunded", "refund.refundedAt": new Date(), ...(refundId ? { "refund.razorpayRefundId": refundId } : {}) } },
  );
  if (saved.matchedCount === 0) return problem(409, "no-refund-due", "This order has no refund due. Reload the page.");
  await recordChange(order._id, by, refundAction(order.refund.amount, via));
  await emailRefundSentLater({ order, amount: order.refund.amount, viaRazorpay: via === "razorpay", what: null, key: `refund-${number}` });
  return { result: "done" };
}

// Which item a request is for: its product, size and design (null for a plain piece)
export type RequestItem = { productId: string; size: string; design: string | null };

export type RequestAction = "approve" | "decline" | "complete";

const REQUEST_ACTION_NAMES: Record<RequestAction, string> = { approve: "Approved", decline: "Declined", complete: "Completed" };

// Where each action can be taken from, and where it leaves the request
const REQUEST_MOVES: Record<RequestAction, { from: RequestStatus[]; to: "approved" | "declined" | "completed" }> = {
  approve: { from: ["requested"], to: "approved" },
  decline: { from: ["requested", "approved"], to: "declined" },
  complete: { from: ["approved"], to: "completed" },
};

type RequestOrder = OrderRow & { _id: Types.ObjectId; user: Types.ObjectId; payment: { method: PaymentMethod; razorpayPaymentId?: string | null } };

// The order, item and request a change is for, or the problem
async function findRequest(number: string, which: RequestItem) {
  const order = await OrderModel.findOne({ number, status: PLACED }).lean<RequestOrder>();
  if (!order) return { problem: problem(404, "not-found", "There's no order with that number.") };
  const item = order.items.find(
    (entry) => String(entry.product) === which.productId && entry.size === which.size && itemDesignId(entry) === which.design,
  );
  const request = item ? requestFor(order.requests, item) : null;
  if (!item || !request) return { problem: problem(404, "no-request", "This item has no return or replacement request.") };
  return { order, item, request };
}

// The request's place in the order's list, for updating it alone
const requestFilter = (request: OrderRequestRow) => ({
  "r.product": request.product,
  "r.size": request.size,
  "r.design": request.design ?? null,
  "r.status": request.status,
});

// The most a return can refund: what its pieces cost, and never more than the order's total
const refundCap = (order: RequestOrder, item: OrderItemRow, request: OrderRequestRow) => Math.min(item.price * request.quantity, order.total);

// Moves a return or replacement request on: approved or declined, then completed once the piece is
// back (a return, with refund: rupees to send back) or the new one is sent (a replacement). note: for
// the customer, emailed with the change.
export async function updateRequest(
  number: string,
  which: RequestItem,
  { action, note, refund }: { action: RequestAction; note: string; refund: number | null },
  by: Actor,
): Promise<AdminChange> {
  await requireDatabase();
  const found = await findRequest(number, which);
  if ("problem" in found) return found.problem!;
  const { order, item, request } = found;
  const move = REQUEST_MOVES[action];
  if (!move.from.includes(request.status)) return problem(409, "request-changed", "This request changed since the page opened. Reload it.");
  const kind = request.kind as RequestKind;
  const refunding = action === "complete" && kind === "return" && refund !== null && refund > 0;
  if (refunding && refund! > refundCap(order, item, request)) {
    return problem(400, "refund-too-big", `A refund for this item can be up to ${formatRupees(refundCap(order, item, request))}.`);
  }
  const trimmed = note.trim().slice(0, REQUEST_NOTE_MAX);
  const set: Record<string, unknown> = { "requests.$[r].status": move.to, "requests.$[r].updatedAt": new Date() };
  if (trimmed) set["requests.$[r].note"] = trimmed;
  if (refunding) set["requests.$[r].refund"] = { amount: refund, status: "due" };
  const saved = await OrderModel.updateOne(
    { _id: order._id },
    { $set: set, ...(trimmed ? {} : { $unset: { "requests.$[r].note": "" } }) },
    { arrayFilters: [requestFilter(request)] },
  );
  if (saved.modifiedCount === 0) return problem(409, "request-changed", "This request changed since the page opened. Reload it.");
  await recordChange(
    order._id,
    by,
    `${REQUEST_ACTION_NAMES[action]} the ${kind === "return" ? "return" : "replacement"} of ${item.name} (${item.size})${
      refunding ? `, ${formatRupees(refund!)} to refund` : ""
    }`,
  );
  await emailRequestUpdateLater({
    order,
    item: { ...item, design: item.design ?? null },
    kind,
    status: move.to,
    note: trimmed,
    refund: refunding ? refund : null,
    key: `request-${move.to}-${number}-${which.productId}-${which.size}-${which.design ?? "plain"}`,
  });
  return { result: "done" };
}

// Pays a completed return's refund: through Razorpay, or noted as sent some other way
export async function refundRequest(number: string, which: RequestItem, via: RefundVia, by: Actor): Promise<AdminChange> {
  await requireDatabase();
  const found = await findRequest(number, which);
  if ("problem" in found) return found.problem!;
  const { order, item, request } = found;
  if (request.refund?.status !== "due") return problem(409, "no-refund-due", "This request has no refund due. Reload the page.");
  let refundId: string | undefined;
  if (via === "razorpay") {
    const sent = await razorpayRefund(order, request.refund.amount);
    if ("problem" in sent) return sent.problem!;
    refundId = sent.id;
  }
  const saved = await OrderModel.updateOne(
    { _id: order._id },
    {
      $set: {
        "requests.$[r].refund.status": "refunded",
        "requests.$[r].refund.refundedAt": new Date(),
        ...(refundId ? { "requests.$[r].refund.razorpayRefundId": refundId } : {}),
      },
    },
    { arrayFilters: [{ ...requestFilter(request), "r.refund.status": "due" }] },
  );
  if (saved.modifiedCount === 0) return problem(409, "no-refund-due", "This request has no refund due. Reload the page.");
  await recordChange(order._id, by, refundAction(request.refund.amount, via, ` for ${item.name} (${item.size})`));
  await emailRefundSentLater({
    order,
    amount: request.refund.amount,
    viaRazorpay: via === "razorpay",
    what: `${item.name} (size ${item.size})`,
    key: `refund-${number}-${which.productId}-${which.size}-${which.design ?? "plain"}`,
  });
  return { result: "done" };
}

export type UnpaidOrderView = {
  number: string;
  createdAt: string;
  total: number;
  items: { name: string; size: string; quantity: number }[];
  customer: { name: string | null; email: string | null };
  razorpayOrderId: string | null;
  // Until when its pieces are held; null once given back
  holdUntil: string | null;
  // Another checkout by the customer replaced it
  replaced: boolean;
};

// An order still waiting for its online payment, for the admin panel to check with Razorpay
export async function findUnpaidOrder(number: string): Promise<UnpaidOrderView | null> {
  await requireDatabase();
  const row = await OrderModel.findOne({ number, status: "awaiting-payment" }).lean();
  if (!row) return null;
  const user = await UserModel.findById(row.user, { name: 1, email: 1 }).lean();
  return {
    number: row.number,
    createdAt: row.createdAt.toISOString(),
    total: row.total,
    items: row.items.map((item) => ({ name: item.name, size: item.size, quantity: item.quantity })),
    customer: { name: user?.name ?? null, email: user?.email ?? null },
    razorpayOrderId: row.payment.razorpayOrderId ?? null,
    holdUntil: row.payment.holdUntil && !row.payment.holdReleasedAt ? row.payment.holdUntil.toISOString() : null,
    replaced: Boolean(row.payment.replacedAt),
  };
}

// Asks Razorpay whether an unpaid order was paid after all, and records the payment if so. Answers
// whether it was.
export async function checkUnpaidOrder(number: string, by: Actor): Promise<AdminChange | { result: "paid" | "unpaid" }> {
  await requireDatabase();
  const row = await OrderModel.findOne({ number, status: "awaiting-payment" }, { "payment.razorpayOrderId": 1 }).lean();
  if (!row) return problem(409, "not-unpaid", "This order isn't waiting for payment any more. Reload the page.");
  if (!row.payment.razorpayOrderId) return { result: "unpaid" };
  try {
    const paymentId = await paidPaymentFor(row.payment.razorpayOrderId);
    if (!paymentId) return { result: "unpaid" };
    await markOrderPaid(row.payment.razorpayOrderId, paymentId);
    await recordChange(row._id, by, "Found the payment on Razorpay");
    return { result: "paid" };
  } catch (error) {
    if (!(error instanceof RazorpayError)) throw error;
    return problem(502, "razorpay-failed", "Couldn't reach Razorpay. Try again in a minute.");
  }
}
