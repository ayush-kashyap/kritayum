import "server-only";
import { requireDatabase } from "@/app/lib/db";
import { isOrderNumber, ORDER_STEPS, type OrderView } from "@/app/lib/order-rules";
import { toOrderView, VIEW_FIELDS, type OrderRow } from "@/app/lib/orders";
import { getShopSettings } from "@/app/lib/shop-settings";
import { OrderModel } from "@/app/models/order";

// Delivery receipts: printed from the admin panel to go with each parcel. The top part is the label
// for the parcel (who it's for, where it's from, cash to collect); below it, the receipt that goes
// inside, listing what was bought.

// The most receipts printed at once
export const MAX_RECEIPTS = 50;

// Orders printed together from the orders list: those still being packed or about to be sent
export const RECEIPT_STATUSES = ["placed", "packed"] as const;
export type ReceiptStatus = (typeof RECEIPT_STATUSES)[number];
export const isReceiptStatus = (value: unknown): value is ReceiptStatus => RECEIPT_STATUSES.includes(value as ReceiptStatus);

// a4: label and receipt on one A4 sheet; label: just the label, on a 4 × 6 inch sticker
export const RECEIPT_PAPERS = ["a4", "label"] as const;
export type ReceiptPaper = (typeof RECEIPT_PAPERS)[number];

// The order numbers asked for, as written in the address ("KYM1,KYM2"): real order numbers only,
// each once, at most MAX_RECEIPTS
export function readReceiptNumbers(value: unknown) {
  const raw = typeof value === "string" ? value : Array.isArray(value) ? value.join(",") : "";
  return [
    ...new Set(
      raw
        .split(",")
        .map((part) => part.trim().toUpperCase())
        .filter(isOrderNumber),
    ),
  ].slice(0, MAX_RECEIPTS);
}

// The orders to print, with the shop's details for the "from" address. By number, in the order
// asked for; or every order in a status, oldest first, as they'd be packed. more: orders in that
// status beyond MAX_RECEIPTS, left for the next print.
export async function findReceiptOrders(choice: { numbers: string[] } | { status: ReceiptStatus }) {
  await requireDatabase();
  const query = "numbers" in choice ? { number: { $in: choice.numbers }, status: { $in: [...ORDER_STEPS] } } : { status: choice.status };
  const [rows, total, settings] = await Promise.all([
    OrderModel.find(query, VIEW_FIELDS).sort({ createdAt: 1 }).limit(MAX_RECEIPTS).lean<OrderRow[]>(),
    "numbers" in choice ? Promise.resolve(0) : OrderModel.countDocuments(query),
    getShopSettings(),
  ]);
  let orders: OrderView[] = rows.map((row) => toOrderView(row));
  if ("numbers" in choice) {
    const at = new Map(choice.numbers.map((number, index) => [number, index]));
    orders = orders.sort((a, b) => (at.get(a.number) ?? 0) - (at.get(b.number) ?? 0));
  }
  return {
    orders,
    more: Math.max(0, total - orders.length),
    shop: { legalName: settings.legalName, address: settings.address, phone: settings.phone, gstin: settings.gstin },
  };
}

export type ReceiptShop = Awaited<ReturnType<typeof findReceiptOrders>>["shop"];
