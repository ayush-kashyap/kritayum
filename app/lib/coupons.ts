import "server-only";
import type { Types } from "mongoose";
import { cache } from "react";
import { getCategoryTree } from "@/app/lib/categories";
import { categoryLabel } from "@/app/lib/category-tree";
import {
  couponTerms,
  describeCoupon,
  formatCouponDate,
  priceCoupon,
  type CartCoupon,
  type CouponKind,
  type CouponLine,
  type CouponOffer,
  type CouponRules,
  type CouponScope,
} from "@/app/lib/coupon-rules";
import { requireDatabase } from "@/app/lib/db";
import type { OrderStatus } from "@/app/lib/order-rules";
import { HOLDING } from "@/app/lib/stock-holds";
import { CouponModel, type Coupon } from "@/app/models/coupon";
import { OrderModel } from "@/app/models/order";

// Coupons as the shop uses them: whether a customer can use one, and what it takes off their cart

export type CouponRow = Coupon & { _id: Types.ObjectId; createdAt: Date; updatedAt: Date };

// Orders that count as using their coupon: placed and not cancelled, so cancelling gives the use back
export const USED_STATUSES: OrderStatus[] = ["placed", "packed", "shipped", "out-for-delivery", "delivered"];

// How many coupons the cart offers at most
const MAX_OFFERS = 10;

export function rulesOf(row: CouponRow): CouponRules {
  return {
    kind: row.kind as CouponKind,
    percent: row.percent ?? null,
    amount: row.amount ?? null,
    buyQuantity: row.buyQuantity ?? null,
    getQuantity: row.getQuantity ?? null,
    getPercent: row.getPercent ?? null,
    maxDiscount: row.maxDiscount ?? null,
    minSpend: row.minSpend ?? null,
    scope: (row.scope ?? "all") as CouponScope,
    categories: row.categories ?? [],
    products: (row.products ?? []).map(String),
    excludeSaleItems: Boolean(row.excludeSaleItems),
    firstOrderOnly: Boolean(row.firstOrderOnly),
    startsAt: row.startsAt?.toISOString() ?? null,
    endsAt: row.endsAt?.toISOString() ?? null,
    maxUses: row.maxUses ?? null,
    perCustomer: row.perCustomer ?? null,
  };
}

// Whether the customer has no order yet. Orders waiting for an online payment and cancelled ones
// don't count: they were never delivered. Asked once per request, by the cart's free first-order
// shipping and by first-order coupons.
export const isFirstOrder = cache(async (userId: string) => {
  await requireDatabase();
  return !(await OrderModel.exists({ user: userId, status: { $nin: ["awaiting-payment", "cancelled"] } }));
});

// How many orders have used the coupon in all. Another customer's order being paid holds its use
// while it holds its stock, so the last use can't go to two customers paying at the same time; the
// customer's own doesn't, so trying to pay again isn't refused. except: an order not to count.
function usesInAll(couponId: Types.ObjectId, customerId: string | null, except?: Types.ObjectId) {
  return OrderModel.countDocuments({
    "coupon.couponId": couponId,
    ...(except ? { _id: { $ne: except } } : {}),
    $or: [{ status: { $in: USED_STATUSES } }, { ...HOLDING, ...(customerId ? { user: { $ne: customerId } } : {}) }],
  });
}

function usesBy(couponId: Types.ObjectId, customerId: string, except?: Types.ObjectId) {
  return OrderModel.countDocuments({
    "coupon.couponId": couponId,
    user: customerId,
    status: { $in: USED_STATUSES },
    ...(except ? { _id: { $ne: except } } : {}),
  });
}

// Whether an order waiting for its online payment has lost its offers since it was made: free
// first-order shipping or its coupon, now used up by the customer's other orders or by everyone's.
// Asked when its payment comes after its hold ran out, or its checkout is tried again then, so an
// offer can't be used twice by paying two checkouts.
export async function offersUsedUp(order: {
  _id: Types.ObjectId;
  user: Types.ObjectId;
  shippingWaived?: number | null;
  coupon?: { couponId: Types.ObjectId } | null;
}) {
  await requireDatabase();
  const customerId = String(order.user);
  const ordered = () => OrderModel.exists({ user: order.user, _id: { $ne: order._id }, status: { $in: USED_STATUSES } });
  if ((order.shippingWaived ?? 0) > 0 && (await ordered())) return true;
  if (!order.coupon) return false;
  const row = await CouponModel.findById(order.coupon.couponId, { firstOrderOnly: 1, perCustomer: 1, maxUses: 1 }).lean();
  // A coupon deleted since can't be counted
  if (!row) return false;
  if (row.firstOrderOnly && (await ordered())) return true;
  if (row.perCustomer && (await usesBy(row._id, customerId, order._id)) >= row.perCustomer) return true;
  if (row.maxUses && (await usesInAll(row._id, customerId, order._id)) >= row.maxUses) return true;
  return false;
}

// Why the customer can't use the coupon now, whatever is in their cart; null when they can. A guest
// (customerId null) is checked for everything but their own orders.
async function usableProblem(row: CouponRow, customerId: string | null, now: Date): Promise<string | null> {
  if (!row.active) return "This coupon isn't available right now.";
  if (row.startsAt && row.startsAt > now) return `This coupon can be used from ${formatCouponDate(row.startsAt)}.`;
  if (row.endsAt && row.endsAt < now) return `This coupon expired on ${formatCouponDate(row.endsAt)}.`;
  if (row.maxUses && (await usesInAll(row._id, customerId)) >= row.maxUses) return "This coupon has been fully used.";
  if (!customerId) return null;
  if (row.perCustomer && (await usesBy(row._id, customerId)) >= row.perCustomer) {
    return row.perCustomer === 1 ? "You've already used this coupon." : `You've already used this coupon ${row.perCustomer} times, as many as it allows.`;
  }
  if (row.firstOrderOnly && !(await isFirstOrder(customerId))) return "This coupon is only for your first order.";
  return null;
}

export async function findCouponByCode(code: string) {
  await requireDatabase();
  return CouponModel.findOne({ code }).lean<CouponRow>();
}

export const NO_SUCH_COUPON = "There's no coupon with this code.";

// The coupon with this code on the customer's cart: what it takes off, or why it can't be used now.
// lines are the cart's items; shippingCharged is what their shipping costs before the coupon.
export async function couponForCart(code: string, customerId: string, lines: CouponLine[], shippingCharged: number): Promise<CartCoupon> {
  const row = await findCouponByCode(code);
  if (!row) return { id: null, kind: null, code, summary: "", discount: 0, problem: NO_SUCH_COUPON, note: null };
  const rules = rulesOf(row);
  const shown = { id: String(row._id), kind: rules.kind, code: row.code, summary: describeCoupon(rules), discount: 0, note: null };
  const problem = await usableProblem(row, customerId, new Date());
  if (problem) return { ...shown, problem };
  const priced = priceCoupon(rules, lines, shippingCharged);
  if (priced.result === "not-yet") return { ...shown, problem: priced.message };
  return { ...shown, discount: priced.discount, problem: null, note: priced.note };
}

// The coupons the cart offers: those the shop lists that are running now, newest first, with what
// each would take off this cart. Ones the customer can't use at all, like one they've used up, are
// left out. A guest (customerId null) sees every listed coupon running now.
export async function couponOffers(customerId: string | null, lines: CouponLine[], shippingCharged: number): Promise<CouponOffer[]> {
  await requireDatabase();
  const now = new Date();
  const rows = await CouponModel.find({
    listed: true,
    active: true,
    $and: [{ $or: [{ startsAt: null }, { startsAt: { $lte: now } }] }, { $or: [{ endsAt: null }, { endsAt: { $gte: now } }] }],
  })
    .sort({ createdAt: -1 })
    .limit(MAX_OFFERS)
    .lean<CouponRow[]>();
  if (rows.length === 0) return [];
  const tree = await getCategoryTree();
  const offers = await Promise.all(
    rows.map(async (row): Promise<CouponOffer | null> => {
      if (await usableProblem(row, customerId, now)) return null;
      const rules = rulesOf(row);
      const priced = priceCoupon(rules, lines, shippingCharged);
      return {
        code: row.code,
        summary: describeCoupon(rules),
        description: row.description ?? "",
        terms: couponTerms(rules, (path) => categoryLabel(tree, path), now),
        discount: priced.result === "applied" ? priced.discount : null,
        message: priced.result === "not-yet" ? priced.message : null,
      };
    }),
  );
  return offers.filter((offer) => offer !== null);
}
