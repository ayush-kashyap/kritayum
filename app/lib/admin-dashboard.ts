import "server-only";
import { superAdminEmails } from "@/app/lib/admin-access";
import { countAdminOrders, listAdminOrders } from "@/app/lib/admin-orders";
import { requireDatabase } from "@/app/lib/db";
import { LOW_STOCK } from "@/app/lib/stock";
import { EMPTY_STORE_DETAILS, missingLaunchDetails, type StoreDetails } from "@/app/lib/store-details";
import { getShopSettings } from "@/app/lib/shop-settings";
import { CategoryModel } from "@/app/models/category";
import { OrderModel } from "@/app/models/order";
import { ProductModel } from "@/app/models/product";
import { SentEmailModel } from "@/app/models/sent-email";
import { StaffMemberModel } from "@/app/models/staff-member";
import { UserModel } from "@/app/models/user";

// The numbers on the admin panel's overview, one reader per part of the panel. The overview calls
// only the readers for the parts the signed-in person's role includes (see app/v1/admin/page.tsx),
// so nobody's page ever holds another part's data.

const DAY_MS = 24 * 60 * 60 * 1000;
// India's time is UTC+5:30, all year
const IST_OFFSET_MS = 330 * 60 * 1000;

// When the India day that was daysAgo days before today began
function istDayStart(now: Date, daysAgo: number) {
  const shifted = new Date(now.getTime() + IST_OFFSET_MS);
  shifted.setUTCHours(0, 0, 0, 0);
  return new Date(shifted.getTime() - daysAgo * DAY_MS - IST_OFFSET_MS);
}

// "2026-12-26": the India date of a moment
const istDate = (moment: Date) => new Date(moment.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);

// Orders that count as sales: placed and not cancelled
const SOLD = ["placed", "packed", "shipped", "out-for-delivery", "delivered"];

export type SalesDay = { date: string; revenue: number; orders: number };
export type Sales = { revenue: number; orders: number };

const CHART_DAYS = 14;
const BEST_SELLERS = 5;
const LATEST_ORDERS = 5;

function sum(days: SalesDay[]): Sales {
  return days.reduce((total, day) => ({ revenue: total.revenue + day.revenue, orders: total.orders + day.orders }), { revenue: 0, orders: 0 });
}

// Sales by India day over the last 60 days, what's waiting on the shop, how customers paid, the
// best sellers and the latest orders. For roles with Orders.
export async function ordersDashboard() {
  await requireDatabase();
  const now = new Date();
  const since60 = istDayStart(now, 59);
  const since30 = istDayStart(now, 29);
  const [[facets], counts, latest] = await Promise.all([
    OrderModel.aggregate<{
      days: { _id: string; revenue: number; orders: number }[];
      payments: { _id: string; orders: number }[];
      customers: { count: number }[];
      best: { _id: unknown; name: string; units: number }[];
    }>([
      { $match: { status: { $in: SOLD }, createdAt: { $gte: since60 } } },
      {
        $facet: {
          days: [
            {
              $group: {
                _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: "Asia/Kolkata" } },
                // Less what returns refund, paid or still due
                revenue: { $sum: { $subtract: ["$total", { $sum: "$requests.refund.amount" }] } },
                orders: { $sum: 1 },
              },
            },
          ],
          payments: [{ $match: { createdAt: { $gte: since30 } } }, { $group: { _id: "$payment.method", orders: { $sum: 1 } } }],
          customers: [{ $match: { createdAt: { $gte: since30 } } }, { $group: { _id: "$user" } }, { $count: "count" }],
          best: [
            { $match: { createdAt: { $gte: since30 } } },
            { $sort: { createdAt: 1 } },
            { $unwind: "$items" },
            { $group: { _id: "$items.product", name: { $last: "$items.name" }, units: { $sum: "$items.quantity" } } },
            { $sort: { units: -1, name: 1 } },
            { $limit: BEST_SELLERS },
          ],
        },
      },
    ]),
    countAdminOrders(),
    listAdminOrders({ search: "", filter: "all", page: 1 }),
  ]);

  const byDate = new Map(facets.days.map((day) => [day._id, day]));
  // Every day of the 60, oldest first, with the days without sales as 0
  const days: SalesDay[] = Array.from({ length: 60 }, (_, index) => {
    const date = istDate(istDayStart(now, 59 - index));
    const found = byDate.get(date);
    return { date, revenue: found?.revenue ?? 0, orders: found?.orders ?? 0 };
  });
  const payments = Object.fromEntries(facets.payments.map((row) => [row._id, row.orders]));

  return {
    counts,
    chart: days.slice(-CHART_DAYS),
    today: sum(days.slice(-1)),
    week: sum(days.slice(-7)),
    month: sum(days.slice(-30)),
    previousMonth: sum(days.slice(0, 30)),
    payments: { cod: payments.cod ?? 0, online: payments.online ?? 0 },
    customers: facets.customers[0]?.count ?? 0,
    bestSellers: facets.best.map((row) => ({ id: String(row._id), name: row.name, units: row.units })),
    latest: latest.orders.slice(0, LATEST_ORDERS),
  };
}

export type StockAlert = { id: string; name: string; size: string; quantity: number };

const STOCK_ALERTS = 6;

// Sizes running low (LOW_STOCK pieces or fewer) or sold out, among products whose stock is counted,
// lowest first. For roles with Products.
export async function stockAlerts() {
  await requireDatabase();
  const [result] = await ProductModel.aggregate<{
    rows: { _id: unknown; name: string; size: string; quantity: number }[];
    totals: { low: number; out: number }[];
  }>([
    { $match: { trackStock: true } },
    { $unwind: "$stock" },
    // Only sizes the product still sells
    { $match: { "stock.quantity": { $lte: LOW_STOCK }, $expr: { $in: ["$stock.size", { $ifNull: ["$sizes", []] }] } } },
    { $sort: { "stock.quantity": 1, name: 1 } },
    {
      $facet: {
        rows: [{ $limit: STOCK_ALERTS }, { $project: { name: 1, size: "$stock.size", quantity: "$stock.quantity" } }],
        totals: [{ $group: { _id: null, low: { $sum: 1 }, out: { $sum: { $cond: [{ $lte: ["$stock.quantity", 0] }, 1, 0] } } } }],
      },
    },
  ]);
  return {
    alerts: result.rows.map((row): StockAlert => ({ id: String(row._id), name: row.name, size: row.size, quantity: row.quantity })),
    low: result.totals[0]?.low ?? 0,
    out: result.totals[0]?.out ?? 0,
  };
}

const TOP_CODES = 3;

// The coupon codes used most in the last 30 days, for roles with Coupons
export async function topCoupons() {
  await requireDatabase();
  const since30 = istDayStart(new Date(), 29);
  const rows = await OrderModel.aggregate<{ _id: string; uses: number; discount: number }>([
    { $match: { status: { $in: SOLD }, "coupon.code": { $exists: true }, createdAt: { $gte: since30 } } },
    { $group: { _id: "$coupon.code", uses: { $sum: 1 }, discount: { $sum: "$coupon.discount" } } },
    { $sort: { uses: -1, discount: -1 } },
    { $limit: TOP_CODES },
  ]);
  return rows.map((row) => ({ code: row._id, uses: row.uses, discount: row.discount }));
}

// The email sent most recently, and when, for roles with Emails
export async function latestEmail() {
  await requireDatabase();
  const [row] = await SentEmailModel.aggregate<{ _id: unknown; subject: string; createdAt: Date; total: number; sent: number }>([
    { $sort: { createdAt: -1, _id: -1 } },
    { $limit: 1 },
    {
      $project: {
        subject: 1,
        createdAt: 1,
        total: { $size: "$recipients" },
        sent: { $size: { $filter: { input: "$recipients", cond: { $eq: ["$$this.status", "sent"] } } } },
      },
    },
  ]);
  return row ? { id: String(row._id), subject: row.subject, sentAt: row.createdAt.toISOString(), total: row.total, sent: row.sent } : null;
}

// How many people are on the team, and how many can't open the panel yet (no account, or no
// password), for roles with Team
export async function teamSummary() {
  await requireDatabase();
  const members = await StaffMemberModel.find({}, { email: 1 }).lean();
  const emails = [...new Set([...superAdminEmails(), ...members.map((member) => member.email)])];
  const ready = await UserModel.countDocuments({ email: { $in: emails }, passwordSetAt: { $exists: true, $ne: null } });
  return { people: emails.length, waiting: emails.length - ready };
}

// The store details that are still empty (receipts, labels and the policy pages use them), and how
// many of those are ones to fill in before launch, for roles with Settings
export async function emptyStoreDetails() {
  const settings = await getShopSettings();
  const fields = Object.keys(EMPTY_STORE_DETAILS) as (keyof StoreDetails)[];
  const empty = fields.filter((field) => settings[field] === "" || settings[field] === null);
  return { empty: empty.length, of: fields.length, launch: missingLaunchDetails(settings).length };
}

// How many categories the menu has, and how many are hidden; none saved means the shop still uses the
// built-in menu. For roles with Menu.
export async function menuSummary() {
  await requireDatabase();
  const [total, hidden] = await Promise.all([CategoryModel.countDocuments(), CategoryModel.countDocuments({ visible: false })]);
  return { total, hidden };
}
