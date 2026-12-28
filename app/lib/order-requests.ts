import "server-only";
import type { Types } from "mongoose";
import type { AccountUser } from "@/app/lib/account-api";
import { OBJECT_ID } from "@/app/lib/cart-lines";
import { requireDatabase } from "@/app/lib/db";
import { emailRequestLater } from "@/app/lib/order-emails";
import {
  isRequestKind,
  isRequestReason,
  formatOrderDate,
  REQUEST_DETAILS_MAX,
  REQUEST_KIND_NAMES,
  requestKindsFor,
  type OrderRequestView,
  type RequestKind,
  type RequestReason,
} from "@/app/lib/order-rules";
import {
  currentProductsFor,
  itemDesignId,
  itemReturns,
  replacementSizes,
  requestFor,
  returnDeadline,
  type OrderItemRow,
  type OrderRequestRow,
} from "@/app/lib/orders";
import { OrderModel, type Order } from "@/app/models/order";

// Returns and replacements: a customer asks for one for an item of a placed order (a product in one
// size), as its return policy allows, and the shop takes it from there by email. One per item.
//
// Only once the order is delivered, and within the policy's days from delivery.

export type RequestInput = {
  productId: string;
  size: string;
  // For a custom print, its design's id; null for a plain piece
  design: string | null;
  kind: RequestKind;
  quantity: number;
  reason: RequestReason;
  details: string;
  // For a replacement: the size wanted
  newSize: string | null;
};

export type RequestResult =
  | { result: "requested"; request: OrderRequestView }
  | { result: "problem"; status: number; reason: string; error: string; fields?: Record<string, string> };

const problem = (status: number, reason: string, error: string, fields?: Record<string, string>): RequestResult => ({
  result: "problem",
  status,
  reason,
  error,
  ...(fields ? { fields } : {}),
});

// The request a form sent, checked for shape. Whether the order allows it is checked by requestReturn.
export function readRequestInput(body: Record<string, unknown>): { input: RequestInput } | { fields: Record<string, string> } {
  const fields: Record<string, string> = {};
  const { productId, size, design, kind, quantity, reason, details, newSize } = body;
  if (
    typeof productId !== "string" ||
    !OBJECT_ID.test(productId) ||
    typeof size !== "string" ||
    !size ||
    (design != null && (typeof design !== "string" || !OBJECT_ID.test(design)))
  ) {
    fields.item = "Choose the item to send back";
  }
  if (!isRequestKind(kind)) fields.kind = "Choose a return or a replacement";
  if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 1) fields.quantity = "Choose how many";
  if (!isRequestReason(reason)) fields.reason = "Choose a reason";
  const note = typeof details === "string" ? details.replace(/\r\n?/g, "\n").trim() : details == null ? "" : null;
  if (note === null) fields.details = "Write it as text";
  else if (note.length > REQUEST_DETAILS_MAX) fields.details = `Keep it to ${REQUEST_DETAILS_MAX} characters`;
  else if (reason === "other" && !note) fields.details = "Tell us what's wrong";
  if (newSize != null && typeof newSize !== "string") fields.newSize = "Choose the size you want";
  if (Object.keys(fields).length > 0) return { fields };
  return {
    input: {
      productId: productId as string,
      size: size as string,
      design: (design as string | null | undefined) ?? null,
      kind: kind as RequestKind,
      quantity: quantity as number,
      reason: reason as RequestReason,
      details: note as string,
      newSize: kind === "replace" && typeof newSize === "string" && newSize ? newSize : null,
    },
  };
}

type OrderRecord = Order & { _id: Types.ObjectId; createdAt: Date };

// Records a customer's return or replacement request for an item of one of their placed orders,
// and emails it to them and to support
export async function requestReturn(user: AccountUser, number: string, input: RequestInput): Promise<RequestResult> {
  await requireDatabase();
  const order = await OrderModel.findOne({ user: user._id, number, status: { $ne: "awaiting-payment" } }).lean<OrderRecord>();
  if (!order) return problem(404, "not-found", "There's no order with that number.");
  if (order.status !== "delivered") {
    return problem(409, "not-delivered", "You can ask for a return or replacement once the order is delivered.");
  }
  const item = (order.items as OrderItemRow[]).find(
    (bought) => String(bought.product) === input.productId && bought.size === input.size && itemDesignId(bought) === input.design,
  );
  if (!item) return problem(404, "item-not-found", "That item isn't in this order.");
  const requests = order.requests as OrderRequestRow[] | undefined;
  if (requestFor(requests, item)) return problem(409, "already-requested", "You've already asked to send this item back.");

  const current = await currentProductsFor([item]);
  const returns = itemReturns(item, current);
  const kinds = requestKindsFor(returns);
  if (kinds.length === 0) return problem(409, "not-returnable", "This product can't be returned or replaced.");
  const until = returnDeadline(order.tracking?.deliveredAt, returns);
  if (!until || Date.now() > until.getTime()) {
    return problem(409, "window-closed", until ? `The time to send this back ended on ${formatOrderDate(until.toISOString())}.` : "This product can't be sent back now.");
  }
  const fields: Record<string, string> = {};
  if (!kinds.includes(input.kind)) {
    fields.kind = `This product can only be sent back for a ${REQUEST_KIND_NAMES[kinds[0]].toLowerCase()}`;
  }
  if (input.quantity > item.quantity) {
    fields.quantity = item.quantity === 1 ? "You bought 1 of these" : `You bought ${item.quantity} of these`;
  }
  if (input.kind === "replace" && (!input.newSize || !replacementSizes(item, current).includes(input.newSize))) {
    fields.newSize = "Choose the size you want";
  }
  if (Object.keys(fields).length > 0) return problem(400, "invalid-details", "Check the highlighted details.", fields);

  const designId = (item.design?.designId as Types.ObjectId | undefined) ?? null;
  const request = {
    product: item.product as Types.ObjectId,
    size: item.size,
    design: designId ?? undefined,
    kind: input.kind,
    quantity: input.quantity,
    reason: input.reason,
    details: input.details || undefined,
    newSize: input.newSize ?? undefined,
    status: "requested" as const,
    requestedAt: new Date(),
  };
  // Only if no request for this item came in at the same moment
  const saved = await OrderModel.updateOne(
    { _id: order._id, status: "delivered", requests: { $not: { $elemMatch: { product: item.product, size: item.size, design: designId } } } },
    { $push: { requests: request } },
  );
  if (saved.modifiedCount === 0) return problem(409, "already-requested", "You've already asked to send this item back.");

  await emailRequestLater({
    order,
    item: item as Order["items"][number],
    request: { kind: input.kind, quantity: input.quantity, reason: input.reason, details: input.details, newSize: input.newSize },
    returns,
    customer: { name: user.name, email: user.email },
  });
  return {
    result: "requested",
    request: {
      kind: request.kind,
      quantity: request.quantity,
      reason: request.reason,
      details: input.details,
      newSize: input.newSize,
      status: request.status,
      requestedAt: request.requestedAt.toISOString(),
      note: "",
      updatedAt: null,
      refund: null,
    },
  };
}
