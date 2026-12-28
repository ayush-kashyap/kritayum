import "server-only";
import type { Types } from "mongoose";
import { requireDatabase } from "@/app/lib/db";
import type { OrderStatus } from "@/app/lib/order-rules";
import { OrderModel } from "@/app/models/order";

// An account can't be deleted while one of its orders is on its way: the shop still needs to reach
// the customer about it. Delivered and cancelled orders don't stop it.
const UNDERWAY: OrderStatus[] = ["placed", "packed", "shipped", "out-for-delivery"];

export const ORDER_UNDERWAY = "You have an order on its way. You can delete your account once it's delivered or cancelled.";

// Whether the customer has an order on its way
export async function hasOrderUnderway(userId: Types.ObjectId | string) {
  await requireDatabase();
  return Boolean(await OrderModel.exists({ user: userId, status: { $in: UNDERWAY } }));
}

export function orderUnderwayResponse() {
  return Response.json({ error: ORDER_UNDERWAY, reason: "order-underway" }, { status: 409 });
}
