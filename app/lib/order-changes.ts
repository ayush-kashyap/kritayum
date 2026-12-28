import "server-only";
import { Error as MongooseError, type Types } from "mongoose";
import type { AccountUser } from "@/app/lib/account-api";
import { formatRupees } from "@/app/lib/cart-rules";
import { requireDatabase } from "@/app/lib/db";
import { emailCancellationLater } from "@/app/lib/order-emails";
import { canChangeAddress, cancellationFor, isCancelReason, type CancelReason, type PlacedStatus } from "@/app/lib/order-rules";
import { PLACED } from "@/app/lib/orders";
import { getShopSettings } from "@/app/lib/shop-settings";
import { giveBackOrderStock, parcelWasOut, showStockNow } from "@/app/lib/stock-moves";
import { OrderModel, type Order } from "@/app/models/order";
import { UserModel } from "@/app/models/user";

// What a customer can change on a placed order themselves: cancel it, and until it's packed, move
// its delivery address within the same PIN code

const problem = (status: number, reason: string, error: string, fields?: Record<string, string>) =>
  ({ result: "problem", status, reason, error, ...(fields ? { fields } : {}) }) as const;

type OrderRecord = Order & { _id: Types.ObjectId; createdAt: Date; status: PlacedStatus };

// Why an order can't be cancelled, in the customer's words
function cannotCancel(status: PlacedStatus) {
  if (status === "cancelled") return "This order is already cancelled.";
  if (status === "delivered") return "This order is delivered, so it can't be cancelled. You can ask for a return or replacement instead.";
  return "This order has shipped, so it can't be cancelled any more.";
}

// Cancels one of the customer's orders, as cancellationFor allows. expectedCharge is the charge their
// page showed: if it has changed since (the order shipped, or the shop changed the charge), nothing
// happens and they're asked to look again. Orders paid online get a refund due: the total less the charge.
export async function cancelOrder(user: AccountUser, number: string, { expectedCharge, reason }: { expectedCharge: number; reason: CancelReason | null }) {
  await requireDatabase();
  const order = await OrderModel.findOne({ user: user._id, number, status: PLACED }).lean<OrderRecord>();
  if (!order) return problem(404, "not-found", "There's no order with that number.");
  const { cancellationCharge } = await getShopSettings();
  const rule = cancellationFor({ status: order.status, paymentMethod: order.payment.method, total: order.total }, cancellationCharge);
  if (!rule.allowed) return problem(409, "cannot-cancel", cannotCancel(order.status));
  if (rule.charge !== expectedCharge) {
    return problem(
      409,
      "charge-changed",
      rule.charge > 0
        ? `This order has shipped, so cancelling it now costs ${formatRupees(rule.charge)}. Check and try again.`
        : "Cancelling this order is free now. Check and try again.",
    );
  }

  const refundAmount = order.payment.method === "online" ? order.total - rule.charge : 0;
  const cancellation = { at: new Date(), by: "customer" as const, reason: reason ?? undefined, charge: rule.charge, statusBefore: order.status };
  const refund = refundAmount > 0 ? { amount: refundAmount, status: "due" as const } : undefined;
  // Already with the courier: its pieces go back once the parcel is back with the shop
  const parcelOut = parcelWasOut(order.status);
  // Only if the shop didn't move it on at the same moment
  const saved = await OrderModel.updateOne(
    { _id: order._id, status: order.status },
    { $set: { status: "cancelled", cancellation, ...(refund ? { refund } : {}), ...(parcelOut ? { awaitingParcelBack: true } : {}) } },
  );
  if (saved.modifiedCount === 0) return problem(409, "status-changed", "This order changed just now. Check it and try again.");
  // What it took from the stock goes back, unless it's still with the courier
  if (!parcelOut) showStockNow(await giveBackOrderStock(order._id));
  await emailCancellationLater({ order, cancellation, refund: refund ?? null, customer: { name: user.name, email: user.email } });
  return { result: "done", value: { charge: rule.charge, refund: refundAmount } } as const;
}

export function readCancelInput(body: Record<string, unknown>) {
  const { expectedCharge, reason } = body;
  if (typeof expectedCharge !== "number" || !Number.isInteger(expectedCharge) || expectedCharge < 0) return null;
  if (reason != null && reason !== "" && !isCancelReason(reason)) return null;
  return { expectedCharge, reason: isCancelReason(reason) ? reason : null };
}

const EDITABLE = ["fullName", "phone", "line1", "line2", "landmark"] as const;
const OPTIONAL = new Set<string>(["line2", "landmark"]);

export type NewOrderAddress = Record<(typeof EDITABLE)[number], string>;

// The address fields a request sends. The PIN code, city and state stay the order's.
export function readAddressInput(body: Record<string, unknown>): { input: Partial<NewOrderAddress> } | { fields: Record<string, string> } {
  const input: Partial<NewOrderAddress> = {};
  const fields: Record<string, string> = {};
  for (const field of EDITABLE) {
    const value = body[field];
    if (value == null) continue;
    if (typeof value !== "string") fields[field] = "Enter it as text";
    else input[field] = value;
  }
  for (const locked of ["pincode", "city", "state"] as const) {
    if (locked in body) fields[locked] = "The PIN code, city and state can't change after ordering";
  }
  return Object.keys(fields).length > 0 ? { fields } : { input };
}

// Moves the order's delivery to another address in the same PIN code, checked by the same rules as
// saved addresses, until the order is packed
export async function changeOrderAddress(user: AccountUser, number: string, input: Partial<NewOrderAddress>) {
  await requireDatabase();
  const order = await OrderModel.findOne({ user: user._id, number, status: PLACED }, { status: 1, address: 1 }).lean<OrderRecord>();
  if (!order) return problem(404, "not-found", "There's no order with that number.");
  if (!canChangeAddress(order.status)) {
    return problem(409, "address-locked", "This order is already packed, so its address can't change any more.");
  }

  // The saved-address rules, on a draft that's never saved: required fields, lengths, the mobile number
  const blankToNothing = (field: string, value: string | undefined) => (OPTIONAL.has(field) && !value?.trim() ? undefined : (value ?? ""));
  const draft = new UserModel({
    addresses: [
      {
        ...Object.fromEntries(EDITABLE.map((field) => [field, blankToNothing(field, input[field])])),
        city: order.address.city,
        state: order.address.state,
        pincode: order.address.pincode,
      },
    ],
  });
  let errors: MongooseError.ValidationError["errors"] = {};
  try {
    await draft.validate();
  } catch (error) {
    if (!(error instanceof MongooseError.ValidationError)) throw error;
    errors = error.errors;
  }
  const fields: Record<string, string> = {};
  for (const [path, error] of Object.entries(errors)) {
    if (path.startsWith("addresses.0.")) fields[path.slice("addresses.0.".length)] ??= error.message;
  }
  if (Object.keys(fields).length > 0) return problem(400, "invalid-details", "Check the highlighted details.", fields);

  const checked = draft.addresses[0];
  const address = {
    fullName: checked.fullName,
    phone: checked.phone,
    line1: checked.line1,
    line2: checked.line2 ?? undefined,
    landmark: checked.landmark ?? undefined,
    city: order.address.city,
    state: order.address.state,
    pincode: order.address.pincode,
  };
  // Only if it wasn't packed at the same moment
  const saved = await OrderModel.updateOne({ _id: order._id, status: "placed" }, { $set: { address, addressChangedAt: new Date() } });
  if (saved.matchedCount === 0) return problem(409, "address-locked", "This order was packed just now, so its address can't change any more.");
  return { result: "done", value: address } as const;
}
