import "server-only";
import type { Types } from "mongoose";
import { getAccountCart } from "@/app/lib/cart";
import { requireDatabase } from "@/app/lib/db";
import { firstPhoto } from "@/app/lib/product-view";
import { readStock } from "@/app/lib/stock";
import { CartModel } from "@/app/models/cart";
import { CheckoutVisitModel } from "@/app/models/checkout-visit";
import { OrderModel } from "@/app/models/order";
import { ProductModel } from "@/app/models/product";
import { RestockRequestModel } from "@/app/models/restock-request";
import { UserModel } from "@/app/models/user";

// The admin panel's Insights: who reached checkout and left, signed-in customers' carts with items
// still in them, and the sold-out sizes customers are waiting for. Shows customers' contact details,
// so only roles with the "insights" area see it.

const DAY_MS = 24 * 60 * 60 * 1000;
export const INSIGHT_PERIODS = [7, 30, 90] as const;
export type InsightPeriod = (typeof INSIGHT_PERIODS)[number];
export const readPeriod = (value: unknown): InsightPeriod => {
  const days = Number(value);
  return (INSIGHT_PERIODS as readonly number[]).includes(days) ? (days as InsightPeriod) : 30;
};
export const PAGE_SIZE = 20;
export const readPage = (value: unknown) => {
  const page = Number(value);
  return Number.isInteger(page) && page >= 1 && page <= 1000 ? page : 1;
};
// Someone still on the checkout page, or in Razorpay's window, hasn't left until this long after
export const STILL_THERE_MS = 30 * 60 * 1000;

export type InsightCustomer = { id: string; name: string | null; email: string | null; phone: string | null };

// Customers' names, emails and phone numbers (from their default address, or their first), by id
async function customersById(ids: Types.ObjectId[]) {
  const rows = await UserModel.find({ _id: { $in: ids } }, { name: 1, email: 1, addresses: 1 }).lean();
  return new Map(
    rows.map((row) => {
      const address = row.addresses?.find((entry) => entry.isDefault) ?? row.addresses?.[0];
      return [String(row._id), { id: String(row._id), name: row.name ?? null, email: row.email ?? null, phone: address?.phone ?? null }];
    }),
  );
}

const unknownCustomer = (id: Types.ObjectId): InsightCustomer => ({ id: String(id), name: null, email: null, phone: null });

// Each customer's orders placed after a time, earliest first: to tell who came back and ordered
async function ordersAfter(users: Types.ObjectId[], after: Date) {
  const rows = await OrderModel.find(
    { user: { $in: users }, status: { $ne: "awaiting-payment" }, createdAt: { $gt: after } },
    { user: 1, number: 1, createdAt: 1 },
  )
    .sort({ createdAt: 1 })
    .lean<{ user: Types.ObjectId; number: string; createdAt: Date }[]>();
  return (user: Types.ObjectId, since: Date) => rows.find((row) => String(row.user) === String(user) && row.createdAt > since) ?? null;
}

const missing = (field: string) => ({ $eq: [{ $ifNull: [field, null] }, null] });
const present = (field: string) => ({ $ne: [{ $ifNull: [field, null] }, null] });

// How far the customers who opened checkout in the period got. A visit is one customer on one day.
export async function checkoutFunnel(days: InsightPeriod) {
  await requireDatabase();
  const now = Date.now();
  const since = new Date(now - days * DAY_MS);
  const cutoff = new Date(now - STILL_THERE_MS);
  const atPayment = { $and: [missing("$orderedAt"), present("$paymentStartedAt"), { $lt: ["$paymentStartedAt", cutoff] }] };
  const beforePlacing = { $and: [missing("$orderedAt"), missing("$paymentStartedAt"), { $lt: ["$lastSeenAt", cutoff] }] };
  const [[totals], first, unpaid] = await Promise.all([
    CheckoutVisitModel.aggregate<{ opened: number; customers: number; ordered: number; atPayment: number; beforePlacing: number; leftValue: number }>(
      [
        { $match: { startedAt: { $gte: since } } },
        {
          $group: {
            _id: null,
            opened: { $sum: 1 },
            customers: { $addToSet: "$user" },
            ordered: { $sum: { $cond: [present("$orderedAt"), 1, 0] } },
            atPayment: { $sum: { $cond: [atPayment, 1, 0] } },
            beforePlacing: { $sum: { $cond: [beforePlacing, 1, 0] } },
            leftValue: { $sum: { $cond: [{ $or: [atPayment, beforePlacing] }, "$total", 0] } },
          },
        },
        { $project: { _id: 0, opened: 1, customers: { $size: "$customers" }, ordered: 1, atPayment: 1, beforePlacing: 1, leftValue: 1 } },
      ],
    ),
    CheckoutVisitModel.findOne({}, { startedAt: 1 }).sort({ startedAt: 1 }).lean(),
    // Online orders started in the period and never paid, from the orders themselves: these go back
    // further than the visits do
    OrderModel.aggregate<{ count: number; value: number }>([
      { $match: { status: "awaiting-payment", createdAt: { $gte: since, $lt: cutoff } } },
      { $group: { _id: null, count: { $sum: 1 }, value: { $sum: "$total" } } },
    ]),
  ]);
  const counts = totals ?? { opened: 0, customers: 0, ordered: 0, atPayment: 0, beforePlacing: 0, leftValue: 0 };
  return {
    ...counts,
    stillThere: counts.opened - counts.ordered - counts.atPayment - counts.beforePlacing,
    // When visits began to be counted, when that's within the period
    countedFrom: first && first.startedAt > since ? first.startedAt.toISOString() : null,
    unpaidOrders: unpaid[0]?.count ?? 0,
    unpaidValue: unpaid[0]?.value ?? 0,
  };
}

export type LeftCheckout = {
  id: string;
  customer: InsightCustomer;
  // "payment": started paying online and didn't finish; "checkout": left before placing the order
  step: "payment" | "checkout";
  unpaidOrder: string | null;
  pieces: number;
  total: number;
  lastSeenAt: string;
  // Their next order after leaving, if they came back
  cameBack: { number: string; at: string } | null;
};

// The visits in the period that ended without an order, latest first, a page at a time
export async function leftCheckouts(days: InsightPeriod, page: number) {
  await requireDatabase();
  const now = Date.now();
  const since = new Date(now - days * DAY_MS);
  const cutoff = new Date(now - STILL_THERE_MS);
  const filter = {
    startedAt: { $gte: since },
    orderedAt: { $exists: false },
    $or: [{ paymentStartedAt: { $lt: cutoff } }, { paymentStartedAt: { $exists: false }, lastSeenAt: { $lt: cutoff } }],
  };
  const [total, visits] = await Promise.all([
    CheckoutVisitModel.countDocuments(filter),
    CheckoutVisitModel.find(filter)
      .sort({ lastSeenAt: -1 })
      .skip((page - 1) * PAGE_SIZE)
      .limit(PAGE_SIZE)
      .lean(),
  ]);
  if (visits.length === 0) return { total, rows: [] as LeftCheckout[] };
  const users = visits.map((visit) => visit.user);
  const earliest = new Date(Math.min(...visits.map((visit) => visit.lastSeenAt.getTime())));
  const [customers, nextOrder] = await Promise.all([customersById(users), ordersAfter(users, earliest)]);
  const rows = visits.map((visit): LeftCheckout => {
    const next = nextOrder(visit.user, visit.lastSeenAt);
    return {
      id: String(visit._id),
      customer: customers.get(String(visit.user)) ?? unknownCustomer(visit.user),
      step: visit.paymentStartedAt ? "payment" : "checkout",
      unpaidOrder: visit.paymentStartedAt ? (visit.orderNumber ?? null) : null,
      pieces: visit.pieces,
      total: visit.total,
      lastSeenAt: visit.lastSeenAt.toISOString(),
      cameBack: next ? { number: next.number, at: next.createdAt.toISOString() } : null,
    };
  });
  return { total, rows };
}

export type CartRow = {
  customer: InsightCustomer;
  updatedAt: string;
  // Changed in the last half hour: they may still be shopping
  activeNow: boolean;
  items: { key: string; name: string; size: string; quantity: number; price: number; printed: boolean; image: string | null }[];
  // In the cart but can't be bought now, like a sold-out size
  unavailable: { key: string; name: string; size: string; reason: string }[];
  count: number;
  total: number;
  reachedCheckoutAt: string | null;
  lastOrder: { number: string; at: string; count: number } | null;
};

// Signed-in customers' carts with something in them, latest change first, a page at a time. Items
// they've ordered leave the cart, so everything here wasn't ordered. Guests' carts are kept in their
// browsers, so they can't be listed.
export async function abandonedCarts(page: number) {
  await requireDatabase();
  const filter = { "items.0": { $exists: true } };
  const [total, [pieces], carts] = await Promise.all([
    CartModel.countDocuments(filter),
    CartModel.aggregate<{ pieces: number }>([{ $match: filter }, { $group: { _id: null, pieces: { $sum: { $sum: "$items.quantity" } } } }]),
    CartModel.find(filter, { user: 1, updatedAt: 1 })
      .sort({ updatedAt: -1 })
      .skip((page - 1) * PAGE_SIZE)
      .limit(PAGE_SIZE)
      .lean<{ user: Types.ObjectId; updatedAt: Date }[]>(),
  ]);
  if (carts.length === 0) return { total, pieces: pieces?.pieces ?? 0, rows: [] as CartRow[] };
  const users = carts.map((cart) => cart.user);
  const [customers, lastOrders, lastVisits, priced] = await Promise.all([
    customersById(users),
    OrderModel.aggregate<{ _id: Types.ObjectId; number: string; at: Date; count: number }>([
      { $match: { user: { $in: users }, status: { $ne: "awaiting-payment" } } },
      { $sort: { createdAt: -1 } },
      { $group: { _id: "$user", number: { $first: "$number" }, at: { $first: "$createdAt" }, count: { $sum: 1 } } },
    ]),
    CheckoutVisitModel.aggregate<{ _id: Types.ObjectId; at: Date }>([
      { $match: { user: { $in: users } } },
      { $group: { _id: "$user", at: { $max: "$lastSeenAt" } } },
    ]),
    Promise.all(carts.map((cart) => getAccountCart(cart.user))),
  ]);
  const orderOf = new Map(lastOrders.map((row) => [String(row._id), row]));
  const visitOf = new Map(lastVisits.map((row) => [String(row._id), row.at]));
  const rows = carts.map((cart, index): CartRow => {
    const view = priced[index];
    const order = orderOf.get(String(cart.user));
    const visited = visitOf.get(String(cart.user));
    return {
      customer: customers.get(String(cart.user)) ?? unknownCustomer(cart.user),
      updatedAt: cart.updatedAt.toISOString(),
      activeNow: Date.now() - cart.updatedAt.getTime() < STILL_THERE_MS,
      items: view.items.map((item) => ({
        key: `${item.productId}:${item.size}:${item.design?.id ?? ""}`,
        name: item.name,
        size: item.size,
        quantity: item.quantity,
        price: item.price,
        printed: Boolean(item.design),
        image: item.image,
      })),
      unavailable: view.unavailable.map((item) => ({
        key: `${item.productId}:${item.size}:${item.design ?? ""}`,
        name: item.name ?? "A product no longer sold",
        size: item.size,
        reason: item.reason ?? "No longer sold",
      })),
      count: view.count,
      total: view.total,
      reachedCheckoutAt: visited ? visited.toISOString() : null,
      lastOrder: order ? { number: order.number, at: order.at.toISOString(), count: order.count } : null,
    };
  });
  return { total, pieces: pieces?.pieces ?? 0, rows };
}

export type WantedSize = {
  productId: string;
  name: string;
  image: string | null;
  visible: boolean;
  size: string;
  waiting: number;
  since: string;
  // Pieces left now; null when the stock isn't counted
  left: number | null;
};

// The sold-out sizes customers are waiting for, most wanted first, and how many were emailed lately
export async function restockDemand(limit = 100) {
  await requireDatabase();
  const [wanted, [totals], emailed] = await Promise.all([
    RestockRequestModel.aggregate<{ _id: { product: Types.ObjectId; size: string }; waiting: number; since: Date }>([
      { $match: { notifiedAt: { $exists: false } } },
      { $group: { _id: { product: "$product", size: "$size" }, waiting: { $sum: 1 }, since: { $min: "$requestedAt" } } },
      { $sort: { waiting: -1, since: 1 } },
      { $limit: limit },
    ]),
    RestockRequestModel.aggregate<{ requests: number; customers: number }>([
      { $match: { notifiedAt: { $exists: false } } },
      { $group: { _id: null, requests: { $sum: 1 }, customers: { $addToSet: "$user" } } },
      { $project: { _id: 0, requests: 1, customers: { $size: "$customers" } } },
    ]),
    RestockRequestModel.countDocuments({ notifiedAt: { $gte: new Date(Date.now() - 30 * DAY_MS) } }),
  ]);
  const products = new Map(
    (
      await ProductModel.find(
        { _id: { $in: wanted.map((row) => row._id.product) } },
        { name: 1, images: 1, visible: 1, sizes: 1, trackStock: 1, stock: 1 },
      ).lean()
    ).map((product) => [String(product._id), product]),
  );
  const rows = wanted.flatMap((row): WantedSize[] => {
    const product = products.get(String(row._id.product));
    // A product deleted since: its requests are deleted with it
    if (!product) return [];
    return [
      {
        productId: String(product._id),
        name: product.name,
        image: firstPhoto(product.images ?? []),
        visible: Boolean(product.visible),
        size: row._id.size,
        waiting: row.waiting,
        since: row.since.toISOString(),
        left: readStock(product, product.sizes)?.[row._id.size] ?? null,
      },
    ];
  });
  return { requests: totals?.requests ?? 0, customers: totals?.customers ?? 0, emailedLately: emailed, rows };
}
