import "server-only";
import { Error as MongooseError, type HydratedDocument, type Types } from "mongoose";
import { fieldErrorsFrom, fieldErrorsResponse } from "@/app/lib/admin";
import { OBJECT_ID } from "@/app/lib/cart-lines";
import { findCategory, type MenuCategory } from "@/app/lib/category-tree";
import {
  COUPON_LIMITS,
  COUPON_STATUSES,
  couponStatus,
  endOfIndianDay,
  isCouponKind,
  isCouponScope,
  isDay,
  normalizeCode,
  startOfIndianDay,
  type AdminCoupon,
  type ProductChoice,
} from "@/app/lib/coupon-rules";
import { rulesOf, USED_STATUSES, type CouponRow } from "@/app/lib/coupons";
import { isDuplicateKeyError, requireDatabase } from "@/app/lib/db";
import { PLACED_STATUSES, type PlacedStatus } from "@/app/lib/order-rules";
import { firstPhoto } from "@/app/lib/product-view";
import { CouponModel, type Coupon } from "@/app/models/coupon";
import { OrderModel } from "@/app/models/order";
import { ProductModel } from "@/app/models/product";

// Coupons as the admin panel lists, creates and changes them

type Usage = { uses: number; discountGiven: number; lastUsedAt: Date | null };

// How the coupons have been used: orders placed with them that weren't cancelled
async function usageFor(ids: Types.ObjectId[]): Promise<Map<string, Usage>> {
  if (ids.length === 0) return new Map();
  const rows = await OrderModel.aggregate<Usage & { _id: Types.ObjectId }>([
    { $match: { "coupon.couponId": { $in: ids }, status: { $in: USED_STATUSES } } },
    { $group: { _id: "$coupon.couponId", uses: { $sum: 1 }, discountGiven: { $sum: "$coupon.discount" }, lastUsedAt: { $max: "$createdAt" } } },
  ]);
  return new Map(rows.map((row) => [String(row._id), row]));
}

function toAdminCoupon(row: CouponRow, usage: Usage | undefined): AdminCoupon {
  return {
    id: String(row._id),
    code: row.code,
    description: row.description ?? "",
    ...rulesOf(row),
    listed: Boolean(row.listed),
    active: row.active !== false,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    uses: usage?.uses ?? 0,
    discountGiven: usage?.discountGiven ?? 0,
    lastUsedAt: usage?.lastUsedAt?.toISOString() ?? null,
  };
}

export const COUPON_FILTERS = ["all", ...COUPON_STATUSES] as const;
export type CouponFilter = (typeof COUPON_FILTERS)[number];

// The most coupons the list shows
const LISTED_AT_MOST = 500;

// The coupons, newest first, with how many each filter has. search matches the code or description.
export async function listAdminCoupons({ filter, search }: { filter: CouponFilter; search: string }) {
  await requireDatabase();
  const rows = await CouponModel.find().sort({ createdAt: -1, _id: -1 }).limit(LISTED_AT_MOST).lean<CouponRow[]>();
  const usage = await usageFor(rows.map((row) => row._id));
  const now = new Date();
  const all = rows.map((row) => {
    const coupon = toAdminCoupon(row, usage.get(String(row._id)));
    return { coupon, status: couponStatus(coupon, now) };
  });
  const counts = Object.fromEntries(COUPON_FILTERS.map((name) => [name, 0])) as Record<CouponFilter, number>;
  counts.all = all.length;
  for (const { status } of all) counts[status] += 1;
  const words = search.trim().toLowerCase();
  const shown = all.filter(
    ({ coupon, status }) =>
      (filter === "all" || status === filter) &&
      (!words || coupon.code.toLowerCase().includes(words) || coupon.description.toLowerCase().includes(words)),
  );
  return { coupons: shown, counts };
}

// What the overview shows: how many coupons are running, and what they've taken off in all
export async function couponTotals() {
  await requireDatabase();
  const [rows, given] = await Promise.all([
    CouponModel.find({}, { active: 1, startsAt: 1, endsAt: 1, maxUses: 1 }).lean<CouponRow[]>(),
    OrderModel.aggregate<{ uses: number; discountGiven: number }>([
      { $match: { "coupon.couponId": { $exists: true }, status: { $in: USED_STATUSES } } },
      { $group: { _id: null, uses: { $sum: 1 }, discountGiven: { $sum: "$coupon.discount" } } },
    ]),
  ]);
  const usage = await usageFor(rows.filter((row) => row.maxUses).map((row) => row._id));
  const now = new Date();
  const running = rows.filter((row) => {
    const uses = usage.get(String(row._id))?.uses ?? 0;
    return (
      couponStatus(
        { active: row.active !== false, startsAt: row.startsAt?.toISOString() ?? null, endsAt: row.endsAt?.toISOString() ?? null, maxUses: row.maxUses ?? null, uses },
        now,
      ) === "active"
    );
  }).length;
  return { running, uses: given[0]?.uses ?? 0, discountGiven: given[0]?.discountGiven ?? 0 };
}


type ChoiceRow = { _id: Types.ObjectId; name: string; colour?: string | null; images: string[]; price: number; visible?: boolean };
const CHOICE_FIELDS = { name: 1, colour: 1, images: 1, price: 1, visible: 1 };

const toChoice = (row: ChoiceRow): ProductChoice => ({
  id: String(row._id),
  name: row.name,
  colour: row.colour ?? null,
  image: firstPhoto(row.images),
  price: row.price,
  visible: row.visible !== false,
});

// The products with these ids, in the same order. Deleted ones are left out.
export async function productChoices(ids: string[]): Promise<ProductChoice[]> {
  if (ids.length === 0) return [];
  await requireDatabase();
  const rows = await ProductModel.find({ _id: { $in: ids } }, CHOICE_FIELDS).lean<ChoiceRow[]>();
  const byId = new Map(rows.map((row) => [String(row._id), toChoice(row)]));
  return ids.map((id) => byId.get(id)).filter((choice) => choice !== undefined);
}

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Products whose name, slug or colour has the words, newest first, for the form's product search
export async function searchProductChoices(search: string): Promise<ProductChoice[]> {
  await requireDatabase();
  const words = escapeRegex(search.trim());
  const query = words ? { $or: ["name", "slug", "colour"].map((field) => ({ [field]: { $regex: words, $options: "i" } })) } : {};
  const rows = await ProductModel.find(query, CHOICE_FIELDS).sort({ createdAt: -1, _id: -1 }).limit(12).lean<ChoiceRow[]>();
  return rows.map(toChoice);
}

// An order that used the coupon, for its page in the admin panel
export type CouponOrder = { number: string; placedAt: string; status: PlacedStatus; name: string; total: number; discount: number };

// How many orders the coupon's page lists
const RECENT_ORDERS = 10;

// withOrders: also the latest orders that used it, which hold customers' names. Only for roles
// that include Orders (see lib/staff-roles.ts); for the rest they aren't even read.
export async function findAdminCoupon(id: string, { withOrders }: { withOrders: boolean }) {
  if (!OBJECT_ID.test(id)) return null;
  await requireDatabase();
  const row = await CouponModel.findById(id).lean<CouponRow>();
  if (!row) return null;
  const [usage, orders, products] = await Promise.all([
    usageFor([row._id]),
    withOrders
      ? OrderModel.find(
          { "coupon.couponId": row._id, status: { $in: [...PLACED_STATUSES] } },
          { number: 1, createdAt: 1, status: 1, total: 1, "coupon.discount": 1, "address.fullName": 1 },
        )
          .sort({ createdAt: -1 })
          .limit(RECENT_ORDERS)
          .lean()
      : [],
    productChoices((row.products ?? []).map(String)),
  ]);
  const coupon = toAdminCoupon(row, usage.get(String(row._id)));
  return {
    coupon,
    products,
    orders: orders.map(
      (order): CouponOrder => ({
        number: order.number,
        placedAt: order.createdAt.toISOString(),
        status: order.status as PlacedStatus,
        name: order.address.fullName,
        total: order.total,
        discount: order.coupon?.discount ?? 0,
      }),
    ),
  };
}

type CouponValues = Partial<{
  code: string;
  description: string | null;
  kind: Coupon["kind"];
  percent: number | null;
  amount: number | null;
  buyQuantity: number | null;
  getQuantity: number | null;
  getPercent: number | null;
  maxDiscount: number | null;
  minSpend: number | null;
  scope: Coupon["scope"];
  categories: string[];
  products: string[];
  excludeSaleItems: boolean;
  firstOrderOnly: boolean;
  startsAt: Date | null;
  endsAt: Date | null;
  maxUses: number | null;
  perCustomer: number | null;
  listed: boolean;
  active: boolean;
}>;

const NUMBERS = ["percent", "amount", "buyQuantity", "getQuantity", "getPercent", "maxDiscount", "minSpend", "maxUses", "perCustomer"] as const;
const BOOLEANS = {
  excludeSaleItems: "Choose whether items on sale are left out",
  firstOrderOnly: "Choose whether it's for first orders only",
  listed: "Choose whether the cart offers it",
  active: "Choose whether it can be used",
} as const;

const isStringList = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === "string");

// Reads the coupon fields in a request, checking their types, the categories against the shop's
// menu and the products against the shop's. Fields left out aren't changed. The coupon's own rules
// (required fields, ranges, the code's form) are checked when it's saved.
export async function readCouponInput(body: Record<string, unknown>, categories: MenuCategory[]) {
  const values: CouponValues = {};
  const fields: Record<string, string> = {};

  if ("code" in body) {
    if (typeof body.code === "string") values.code = normalizeCode(body.code);
    else fields.code = "Enter a code";
  }
  if ("description" in body) {
    if (body.description === null || typeof body.description === "string") values.description = body.description?.replace(/\s+/g, " ").trim() || null;
    else fields.description = "Enter it as text";
  }
  if ("kind" in body) {
    if (isCouponKind(body.kind)) values.kind = body.kind;
    else fields.kind = "Choose what the coupon takes off";
  }
  for (const key of NUMBERS) {
    if (!(key in body)) continue;
    const value = body[key];
    if (value === null || (typeof value === "number" && Number.isFinite(value))) values[key] = value;
    else fields[key] = "Enter a whole number";
  }
  if ("scope" in body) {
    if (isCouponScope(body.scope)) values.scope = body.scope;
    else fields.scope = "Choose which products it's for";
  }
  if ("categories" in body) {
    const paths = isStringList(body.categories) ? [...new Set(body.categories.map((path) => path.trim()).filter(Boolean))] : null;
    if (!paths) fields.categories = "Give the categories as a list";
    else if (paths.length > COUPON_LIMITS.categories) fields.categories = `Choose up to ${COUPON_LIMITS.categories} categories`;
    else if (paths.some((path) => !findCategory(categories, path))) fields.categories = "One of these categories is no longer in the menu. Choose again.";
    else values.categories = paths;
  }
  if ("products" in body) {
    const ids = isStringList(body.products) ? [...new Set(body.products)] : null;
    if (!ids || ids.some((id) => !OBJECT_ID.test(id))) fields.products = "Give the products as a list";
    else if (ids.length > COUPON_LIMITS.products) fields.products = `Choose up to ${COUPON_LIMITS.products} products`;
    else values.products = ids;
  }
  for (const key of ["startsAt", "endsAt"] as const) {
    if (!(key in body)) continue;
    const value = body[key];
    if (value === null || value === "") values[key] = null;
    else if (isDay(value)) values[key] = key === "startsAt" ? startOfIndianDay(value) : endOfIndianDay(value);
    else fields[key] = "Choose a date";
  }
  for (const [key, message] of Object.entries(BOOLEANS) as [keyof typeof BOOLEANS, string][]) {
    if (!(key in body)) continue;
    if (typeof body[key] === "boolean") values[key] = body[key];
    else fields[key] = message;
  }
  if (values.products && values.products.length > 0 && !fields.products) {
    await requireDatabase();
    const found = await ProductModel.countDocuments({ _id: { $in: values.products } });
    if (found !== values.products.length) fields.products = "One of these products was deleted. Choose again.";
  }
  return { values, fields };
}

const CODE_TAKEN = "Another coupon already uses this code. Choose a different one.";

// What the coupon's own rules find wrong, by field
async function ruleProblems(coupon: HydratedDocument<Coupon>) {
  try {
    await coupon.validate();
    return {};
  } catch (error) {
    if (error instanceof MongooseError.ValidationError) return fieldErrorsFrom(error);
    throw error;
  }
}

// Saves a new or changed coupon. Fields that don't belong to its kind or scope are cleared, so an
// old setting can't come back into force. When the request had problems, the coupon's own rules are
// checked too, so the form shows every problem at once.
export async function saveCoupon(coupon: HydratedDocument<Coupon>, { values, fields }: Awaited<ReturnType<typeof readCouponInput>>, status: 200 | 201) {
  for (const [key, value] of Object.entries(values)) coupon.set(key, value ?? undefined);
  const kind = coupon.kind;
  if (kind !== "percent") coupon.set("percent", undefined);
  if (kind !== "fixed") coupon.set("amount", undefined);
  if (kind !== "buy-get") {
    coupon.set("buyQuantity", undefined);
    coupon.set("getQuantity", undefined);
    coupon.set("getPercent", undefined);
  }
  if (kind !== "percent" && kind !== "buy-get") coupon.set("maxDiscount", undefined);
  if (coupon.scope !== "categories") coupon.set("categories", []);
  if (coupon.scope !== "products") coupon.set("products", []);

  const problems: Record<string, string> = { ...fields };
  if (coupon.scope === "categories" && coupon.categories.length === 0) problems.categories ??= "Choose at least one category";
  if (coupon.scope === "products" && coupon.products.length === 0) problems.products ??= "Choose at least one product";
  if (Object.keys(problems).length > 0) return fieldErrorsResponse({ ...(await ruleProblems(coupon)), ...problems });

  await requireDatabase();
  // A friendly message first; the unique index still catches two saves at the same moment
  if (coupon.isModified("code") && (await CouponModel.exists({ code: coupon.code, _id: { $ne: coupon._id } }))) {
    return fieldErrorsResponse({ code: CODE_TAKEN });
  }
  try {
    await coupon.save();
  } catch (error) {
    if (isDuplicateKeyError(error)) return fieldErrorsResponse({ code: CODE_TAKEN });
    throw error;
  }
  const usage = await usageFor([coupon._id]);
  return Response.json({ coupon: toAdminCoupon(coupon.toObject() as CouponRow, usage.get(String(coupon._id))) }, { status });
}

export function couponNotFoundResponse() {
  return Response.json({ error: "This coupon no longer exists.", reason: "not-found" }, { status: 404 });
}

export async function findCouponDocument(id: string) {
  if (!OBJECT_ID.test(id)) return null;
  await requireDatabase();
  return CouponModel.findById(id);
}
