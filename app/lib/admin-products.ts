import "server-only";
import { Error as MongooseError, type HydratedDocument } from "mongoose";
import { fieldErrorsFrom, fieldErrorsResponse } from "@/app/lib/admin";
import { OBJECT_ID } from "@/app/lib/cart-lines";
import { isDuplicateKeyError, requireDatabase } from "@/app/lib/db";
import { ProductModel, type Product } from "@/app/models/product";
import { findCategory, isProductCategory, type MenuCategory } from "./category-tree";
import { MAX_PHOTOS, MAX_SIZES, photoProblem, type AdminProduct } from "./product-form";
import { SPEC_FIELDS, specsFrom, type SpecField } from "./product-specs";
import { RETURN_POLICIES, type ReturnPolicy } from "./product-view";
import { isSizeSystem, MEASURED_ON, SIZE_UNITS, sizeChartFor, tidyMeasurement, tidySizeLabel, type SizeChart } from "./size-chart";
import { showProductChangesNow } from "./products";

// Products as the admin panel lists, adds, edits and deletes them

type ProductRow = Product & { _id: unknown };

export function toAdminProduct(row: ProductRow): AdminProduct {
  return {
    id: String(row._id),
    name: row.name,
    slug: row.slug,
    colour: row.colour ?? "",
    price: row.price,
    mrp: row.mrp ?? null,
    shippingFee: row.shippingFee ?? null,
    sizes: row.sizes,
    images: row.images,
    category: row.category ?? null,
    description: row.description ?? "",
    ...specsFrom(row),
    packOf: row.packOf ?? null,
    // Every size gets a row, so the form has a place for each
    sizeChart: sizeChartFor(row.sizeChart as SizeChart | null | undefined, row.sizes),
    care: row.care ?? "",
    countryOfOrigin: row.countryOfOrigin ?? "India",
    returnPolicy: (row.returnPolicy as ReturnPolicy | null | undefined) ?? null,
    returnDays: row.returnDays ?? null,
    returnNote: row.returnNote ?? "",
    visible: row.visible,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

// The fields a product form sends. null clears an optional field (colour, MRP, description, care, the
// specifications).
type ProductValues = Partial<Record<SpecField, string | null>> & {
  name?: string;
  slug?: string;
  colour?: string | null;
  price?: number | null;
  mrp?: number | null;
  shippingFee?: number | null;
  sizes?: string[];
  images?: string[];
  category?: string;
  description?: string | null;
  care?: string | null;
  countryOfOrigin?: string;
  returnPolicy?: ReturnPolicy;
  returnDays?: number | null;
  returnNote?: string | null;
  packOf?: number | null;
  sizeChart?: SizeChart | null;
  visible?: boolean;
};

const OPTIONAL_TEXT = ["description", "care", "returnNote", ...SPEC_FIELDS] as const;

const isReturnPolicy = (value: unknown): value is ReturnPolicy => RETURN_POLICIES.includes(value as ReturnPolicy);

// Why a category path can't be used for a product, or null when it can
function categoryProblem(categories: MenuCategory[], path: string) {
  if (isProductCategory(categories, path)) return null;
  const found = findCategory(categories, path);
  if (!found) return "That category isn't in the shop's menu any more. Choose another.";
  if (found.category.children.length > 0) return found.trail.length === 1 ? "Choose a category too" : "Choose a subcategory too";
  return "Choose a department, like Women";
}

const isStringList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// A size chart as the form sends it, checked for shape; its own rules are checked when it's saved.
// null when it isn't one.
function readSizeChart(value: unknown): SizeChart | null {
  if (!isRecord(value)) return null;
  const { unit, measuredOn, measurements, sizeSystems = [], rows, note } = value;
  if (!SIZE_UNITS.includes(unit as SizeChart["unit"]) || !MEASURED_ON.includes(measuredOn as SizeChart["measuredOn"])) return null;
  if (!isStringList(measurements) || !isStringList(sizeSystems) || !Array.isArray(rows) || rows.length > MAX_SIZES) return null;
  if (!rows.every((row) => isRecord(row) && typeof row.size === "string" && isStringList(row.values))) return null;
  if (note !== undefined && note !== null && typeof note !== "string") return null;
  const tidyName = (name: string) => name.trim().replace(/\s+/g, " ");
  const chart = { measurements: measurements.map(tidyName), sizeSystems: sizeSystems.map(tidyName) };
  // Sizes in another system as typed, lengths as numbers
  const tidy = chart.measurements.map((name) => (isSizeSystem(chart, name) ? tidySizeLabel : tidyMeasurement));
  return {
    unit: unit as SizeChart["unit"],
    measuredOn: measuredOn as SizeChart["measuredOn"],
    ...chart,
    rows: (rows as { size: string; values: string[] }[]).map((row) => ({
      size: row.size.trim(),
      values: row.values.map((cell, index) => (tidy[index] ?? tidyMeasurement)(cell)),
    })),
    note: (note ?? "")
      .replace(/\r\n?/g, "\n")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .join("\n"),
  };
}

// Reads the product fields in a request, checking their types, and the category against the shop's
// menu. Fields left out aren't changed, except that a new product needs a category. The product's
// own rules (required fields, prices, sizes, lengths) are checked when it's saved.
export function readProductInput(body: Record<string, unknown>, categories: MenuCategory[], { creating }: { creating: boolean }) {
  const values: ProductValues = {};
  const fields: Record<string, string> = {};

  if ("name" in body) {
    if (typeof body.name === "string") values.name = body.name;
    else fields.name = "Enter the product's name";
  }
  if ("slug" in body) {
    if (typeof body.slug === "string") values.slug = body.slug;
    else fields.slug = "Enter the product's slug";
  }
  if ("colour" in body) {
    if (body.colour === null || typeof body.colour === "string") values.colour = body.colour?.trim() || null;
    else fields.colour = "Enter the colour as text";
  }
  for (const key of ["price", "mrp"] as const) {
    if (!(key in body)) continue;
    const value = body[key];
    if (value === null || (typeof value === "number" && Number.isFinite(value))) values[key] = value;
    else fields[key] = "Enter the price in whole rupees";
  }
  if ("shippingFee" in body) {
    const fee = body.shippingFee;
    // Nothing or ₹0: it ships free
    if (fee === null || fee === 0) values.shippingFee = null;
    else if (typeof fee === "number" && Number.isFinite(fee)) values.shippingFee = fee;
    else fields.shippingFee = "Enter the shipping fee in whole rupees";
  }
  if ("sizes" in body) {
    if (!isStringList(body.sizes)) fields.sizes = "Give the sizes as a list";
    else if (body.sizes.length > MAX_SIZES) fields.sizes = `Give at most ${MAX_SIZES} sizes`;
    else values.sizes = body.sizes.map((size) => size.trim()).filter(Boolean);
  }
  if ("images" in body) {
    const images = isStringList(body.images) ? [...new Set(body.images.map((url) => url.trim()).filter(Boolean))] : null;
    const problem = images?.map(photoProblem).find(Boolean);
    if (!images) fields.images = "Give the photos as a list of addresses";
    else if (images.length > MAX_PHOTOS) fields.images = `Add at most ${MAX_PHOTOS} photos`;
    else if (problem) fields.images = problem;
    else values.images = images;
  }
  // Products added before categories can still be hidden or shown without one
  if ("category" in body || creating) {
    const path = typeof body.category === "string" ? body.category.trim() : "";
    const problem = path ? categoryProblem(categories, path) : "Choose where it's listed: department, category and subcategory";
    if (problem) fields.category = problem;
    else values.category = path;
  }
  for (const key of OPTIONAL_TEXT) {
    if (!(key in body)) continue;
    const value = body[key];
    if (value === null || typeof value === "string") values[key] = value?.replace(/\r\n?/g, "\n").trim() || null;
    else fields[key] = "Enter it as text";
  }
  if ("countryOfOrigin" in body) {
    const country = typeof body.countryOfOrigin === "string" ? body.countryOfOrigin.trim() : "";
    if (country) values.countryOfOrigin = country;
    else fields.countryOfOrigin = "Enter the country it's made in";
  }
  // Every new product says how it can be returned; an older one, once it's saved from the form
  if ("returnPolicy" in body || creating) {
    if (isReturnPolicy(body.returnPolicy)) values.returnPolicy = body.returnPolicy;
    else fields.returnPolicy = "Choose whether it can be returned";
  }
  if ("returnDays" in body) {
    const days = body.returnDays;
    if (days === null || (typeof days === "number" && Number.isFinite(days))) values.returnDays = days;
    else fields.returnDays = "Enter the number of days";
  }
  // Days only mean something for returns and exchanges
  if (values.returnPolicy === "none") values.returnDays = null;
  if ("packOf" in body) {
    const count = body.packOf;
    if (count === null || (typeof count === "number" && Number.isFinite(count))) values.packOf = count;
    else fields.packOf = "Enter the number of pieces";
  }
  if ("sizeChart" in body) {
    const chart = body.sizeChart === null ? null : readSizeChart(body.sizeChart);
    if (body.sizeChart !== null && !chart) fields.sizeChart = "Fill in the size chart again";
    else values.sizeChart = chart;
  }
  if ("visible" in body) {
    if (typeof body.visible === "boolean") values.visible = body.visible;
    else fields.visible = "Choose whether it shows in the shop";
  }
  return { values, fields };
}

const SLUG_TAKEN = "Another product already uses this slug. Change it to something else.";

// What the product's own rules (required fields, prices, sizes, lengths) find wrong, by field
async function ruleProblems(product: HydratedDocument<Product>) {
  try {
    await product.validate();
    return {};
  } catch (error) {
    if (error instanceof MongooseError.ValidationError) return fieldErrorsFrom(error);
    throw error;
  }
}

// Saves a new or changed product, and shows the change in the shop at once. When the request had
// problems, the product's own rules are checked too, so the form shows every problem at once.
export async function saveProduct(
  product: HydratedDocument<Product>,
  { values, fields }: ReturnType<typeof readProductInput>,
  status: 200 | 201,
) {
  for (const [key, value] of Object.entries(values)) product.set(key, value ?? undefined);
  // The size chart keeps a row for each size the product comes in, and only those
  if (product.sizeChart && (values.sizeChart !== undefined || values.sizes !== undefined)) {
    const chart = product.toObject().sizeChart as SizeChart;
    product.set("sizeChart", {
      ...chart,
      rows: product.sizes.map((size) => ({
        size,
        values: chart.measurements.map((_, index) => chart.rows.find((row) => row.size === size)?.values[index] ?? ""),
      })),
    });
  }
  if (Object.keys(fields).length > 0) return fieldErrorsResponse({ ...(await ruleProblems(product)), ...fields });
  await requireDatabase();
  // A friendly message first; the unique index still catches two saves at the same moment
  if (product.isModified("slug") && (await ProductModel.exists({ slug: product.slug, _id: { $ne: product._id } }))) {
    return fieldErrorsResponse({ slug: SLUG_TAKEN });
  }
  try {
    await product.save();
  } catch (error) {
    if (isDuplicateKeyError(error)) return fieldErrorsResponse({ slug: SLUG_TAKEN });
    throw error;
  }
  showProductChangesNow();
  return Response.json({ product: toAdminProduct(product.toObject()) }, { status });
}

export function productNotFoundResponse() {
  return Response.json({ error: "This product no longer exists.", reason: "not-found" }, { status: 404 });
}

// The product to change, or null when there's none with this id
export async function findProductDocument(id: string) {
  if (!OBJECT_ID.test(id)) return null;
  await requireDatabase();
  return ProductModel.findById(id);
}

export async function findAdminProduct(id: string): Promise<AdminProduct | null> {
  if (!OBJECT_ID.test(id)) return null;
  await requireDatabase();
  const row = await ProductModel.findById(id).lean<ProductRow>();
  return row && toAdminProduct(row);
}

export const PRODUCT_FILTERS = ["all", "visible", "hidden", "on-sale"] as const;
export type ProductFilter = (typeof PRODUCT_FILTERS)[number];

const DISCOUNTED = { $expr: { $gt: ["$mrp", "$price"] } };
const FILTER_QUERIES: Record<ProductFilter, object> = {
  all: {},
  visible: { visible: true },
  hidden: { visible: false },
  "on-sale": DISCOUNTED,
};

export const PAGE_SIZE = 20;

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// One page of products, newest first. search matches the name, slug or colour.
export async function listAdminProducts({ search, filter, page }: { search: string; filter: ProductFilter; page: number }) {
  await requireDatabase();
  const query = {
    ...FILTER_QUERIES[filter],
    ...(search
      ? { $or: ["name", "slug", "colour"].map((field) => ({ [field]: { $regex: escapeRegex(search), $options: "i" } })) }
      : {}),
  };
  const total = await ProductModel.countDocuments(query);
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const shownPage = Math.min(Math.max(1, page), pageCount);
  const rows = await ProductModel.find(query)
    .sort({ createdAt: -1, _id: -1 })
    .skip((shownPage - 1) * PAGE_SIZE)
    .limit(PAGE_SIZE)
    .lean<ProductRow[]>();
  return { products: rows.map(toAdminProduct), total, page: shownPage, pageCount };
}

export async function adminProductCounts() {
  await requireDatabase();
  const [total, visible, onSale] = await Promise.all([
    ProductModel.countDocuments(),
    ProductModel.countDocuments(FILTER_QUERIES.visible),
    ProductModel.countDocuments(DISCOUNTED),
  ]);
  return { total, visible, hidden: total - visible, onSale };
}

export async function latestAdminProducts(limit: number) {
  await requireDatabase();
  const rows = await ProductModel.find().sort({ createdAt: -1, _id: -1 }).limit(limit).lean<ProductRow[]>();
  return rows.map(toAdminProduct);
}
