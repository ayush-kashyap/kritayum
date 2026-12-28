import "server-only";
import { Error as MongooseError, type HydratedDocument } from "mongoose";
import { after } from "next/server";
import { fieldErrorsFrom, fieldErrorsResponse } from "@/app/lib/admin";
import { OBJECT_ID } from "@/app/lib/cart-lines";
import { isDuplicateKeyError, requireDatabase } from "@/app/lib/db";
import { CouponModel } from "@/app/models/coupon";
import { OrderModel } from "@/app/models/order";
import { ProductModel, type Product } from "@/app/models/product";
import { findCategory, isProductCategory, type MenuCategory } from "./category-tree";
import {
  customisationProblem,
  customisationSettings,
  isPrintArea,
  PRINT_AREA_INFO,
  PRINT_AREAS,
  readPrintSpot,
  type CustomisationSettings,
} from "./custom-print";
import { MAX_PHOTOS, MAX_SIZES, photoProblem, productPhotoKey, type AdminProduct } from "./product-form";
import { SPEC_FIELDS, specsFrom, type SpecField } from "./product-specs";
import { RETURN_POLICIES, type ReturnPolicy } from "./product-view";
import { MAX_STOCK } from "./stock";
import { isSizeSystem, MEASURED_ON, SIZE_UNITS, sizeChartFor, tidyMeasurement, tidySizeLabel, type SizeChart } from "./size-chart";
import { showProductChangesNow } from "./products";
import { deleteStoredFiles } from "./r2";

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
    // Keys, also for photos saved as full addresses before, so saving again stores keys
    images: row.images.map((saved) => productPhotoKey(saved) ?? saved),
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
    trackStock: row.trackStock ?? false,
    stock: Object.fromEntries(
      row.sizes.flatMap((size) => {
        const saved = row.stock?.find((entry) => entry.size === size);
        return saved ? [[size, saved.quantity]] : [];
      }),
    ),
    customisation: customisationSettings(row.customisation),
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
  customisation?: (Omit<CustomisationSettings, "note"> & { note?: string }) | null;
  trackStock?: boolean;
  visible?: boolean;
};

// The stock the form sends for each size: what the form showed when it opened (null for a size it
// didn't have) and what it says now. Saved as the change, so pieces sold while the form was open
// aren't lost.
type StockChanges = Record<string, { from: number | null; to: number }>;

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

// How the product can be customised, as the form sends it: { enabled, areas: [{ area, price, spot }],
// required, noReturns, note }, spot being null or { image, x, y, w, h } (see PrintSpot). null when it was never set up, so there's nothing to keep; a message
// when it's not right.
function readCustomisationInput(value: unknown): ProductValues["customisation"] | string {
  const retry = "Fill in the custom print settings again";
  if (!isRecord(value)) return retry;
  const { enabled, areas, required, noReturns, note = "" } = value;
  if (typeof enabled !== "boolean" || typeof required !== "boolean" || typeof noReturns !== "boolean" || typeof note !== "string") return retry;
  if (!Array.isArray(areas) || areas.length > PRINT_AREAS.length) return retry;
  const read: CustomisationSettings["areas"] = [];
  for (const option of areas) {
    if (!isRecord(option) || !isPrintArea(option.area) || read.some(({ area }) => area === option.area)) return retry;
    if (typeof option.price !== "number" || !Number.isFinite(option.price)) return "Enter each printing price in whole rupees";
    const spot = option.spot == null ? null : readPrintSpot(option.spot);
    if (option.spot != null && (!spot || !productPhotoKey(spot.image))) return `Mark where the ${PRINT_AREA_INFO[option.area].label.toLowerCase()} is on a photo again`;
    read.push({ area: option.area, price: option.price, spot: spot && { ...spot, image: productPhotoKey(spot.image)! } });
  }
  read.sort((a, b) => PRINT_AREAS.indexOf(a.area) - PRINT_AREAS.indexOf(b.area));
  const settings = { enabled, areas: read, required, noReturns, note: note.replace(/\s+/g, " ").trim() };
  const problem = customisationProblem(settings);
  if (problem) return problem;
  if (!enabled && read.length === 0 && !settings.note) return null;
  return { ...settings, note: settings.note || undefined };
}

// Reads the product fields in a request, checking their types, and the category against the shop's
// menu. Fields left out aren't changed, except that a new product needs a category. The product's
// own rules (required fields, prices, sizes, lengths) are checked when it's saved.
export function readProductInput(body: Record<string, unknown>, categories: MenuCategory[], { creating }: { creating: boolean }) {
  const values: ProductValues = {};
  const fields: Record<string, string> = {};
  let stock: StockChanges | undefined;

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
    const images = isStringList(body.images) ? body.images.map((saved) => saved.trim()).filter(Boolean) : null;
    const problem = images?.map(photoProblem).find(Boolean);
    if (!images) fields.images = "Give the photos as a list";
    else if (images.length > MAX_PHOTOS) fields.images = `Add at most ${MAX_PHOTOS} photos`;
    else if (problem) fields.images = problem;
    // Saved as keys in the bucket, never as addresses (see imageKey in product-view.ts)
    else values.images = [...new Set(images.map((saved) => productPhotoKey(saved)!))];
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
  // Stock is counted unless the product is set not to need it: a new one sent without saying is counted
  if ("trackStock" in body) {
    if (typeof body.trackStock === "boolean") values.trackStock = body.trackStock;
    else fields.trackStock = "Choose whether its stock is counted";
  } else if (creating) {
    values.trackStock = true;
  }
  if ("stock" in body) {
    const read = readStockChanges(body.stock);
    if (typeof read === "string") fields.stock = read;
    else stock = read;
  }
  if ("customisation" in body) {
    const customisation = body.customisation === null ? null : readCustomisationInput(body.customisation);
    if (typeof customisation === "string") fields.customisation = customisation;
    else values.customisation = customisation;
  }
  if ("visible" in body) {
    if (typeof body.visible === "boolean") values.visible = body.visible;
    else fields.visible = "Choose whether it shows in the shop";
  }
  return { values, fields, stock };
}

// The stock the form sends: { [size]: { from, to } }, or a message when it's not right
function readStockChanges(value: unknown): StockChanges | string {
  if (!isRecord(value) || Object.keys(value).length > MAX_SIZES) return "Fill in the stock again";
  const changes: StockChanges = {};
  for (const [size, change] of Object.entries(value)) {
    if (!isRecord(change)) return "Fill in the stock again";
    const { from, to } = change;
    if (typeof to !== "number" || !Number.isInteger(to) || to < 0 || to > MAX_STOCK) {
      return `Enter the pieces left of each size as a whole number, up to ${MAX_STOCK.toLocaleString("en-IN")}`;
    }
    if (from !== null && (typeof from !== "number" || !Number.isInteger(from))) return "Fill in the stock again";
    changes[size.trim()] = { from: from as number | null, to };
  }
  return changes;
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
  { values, fields, stock }: ReturnType<typeof readProductInput>,
  status: 200 | 201,
) {
  for (const [key, value] of Object.entries(values)) product.set(key, value ?? undefined);
  // A product whose stock is counted needs a count for every size it comes in, printed pieces
  // included: sent now, or saved before. 0 is a count; nothing isn't.
  if (product.trackStock) {
    const counted = new Set(((product.toObject().stock ?? []) as { size: string }[]).map((row) => row.size));
    const missing = product.sizes.filter((size) => stock?.[size] === undefined && !counted.has(size));
    if (missing.length > 0 && !fields.stock) {
      fields.stock = `Enter the pieces in stock for ${missing.length === 1 ? "size" : "sizes"} ${missing.join(", ")}, or tick No stock count needed`;
    }
  }
  // A place marked on a photo the product no longer has isn't marked any more
  if (product.customisation?.areas?.length && (values.images !== undefined || values.customisation !== undefined)) {
    const photos = new Set(product.images.map((saved) => productPhotoKey(saved) ?? saved));
    product.customisation.areas.forEach((option, index) => {
      if (option.spot && !photos.has(option.spot.image)) product.set(`customisation.areas.${index}.spot`, undefined);
    });
  }
  // A count for each size the product comes in, and only those: each changed by what the form changed.
  // When the sizes stay the same, the changes are made after saving, each in one atomic update, so an
  // order taking a piece at the same moment isn't undone.
  const stockMoves: { size: string; set?: number; add?: number }[] = [];
  if (stock !== undefined || values.sizes !== undefined || (values.trackStock && !product.stock)) {
    const rows = (product.toObject().stock ?? []) as { size: string; quantity: number }[];
    if (product.stock && JSON.stringify(rows.map((row) => row.size)) === JSON.stringify([...product.sizes])) {
      for (const size of product.sizes) {
        const change = stock?.[size];
        if (!change) continue;
        if (change.from === null) stockMoves.push({ size, set: change.to });
        else if (change.to !== change.from) stockMoves.push({ size, add: change.to - change.from });
      }
    } else {
      // A size that was never counted gets a row only once it's given a count, so a product whose stock
      // isn't counted doesn't get made-up zeros, and counting it later still asks for every size
      product.set(
        "stock",
        product.sizes.flatMap((size) => {
          const saved = rows.find((row) => row.size === size);
          const change = stock?.[size];
          if (!saved && !change) return [];
          const now = saved?.quantity ?? 0;
          return [{ size, quantity: !change ? now : change.from === null ? change.to : now + change.to - change.from }];
        }),
      );
    }
  }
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
  if (stockMoves.length === 0) {
    showProductChangesNow();
    return Response.json({ product: toAdminProduct(product.toObject()) }, { status });
  }
  for (const { size, set, add } of stockMoves) {
    await ProductModel.updateOne(
      { _id: product._id, "stock.size": size },
      set === undefined ? { $inc: { "stock.$.quantity": add } } : { $set: { "stock.$.quantity": set } },
    );
  }
  // Kept within the rule for each size's count
  await ProductModel.updateOne({ _id: product._id }, { $min: { "stock.$[].quantity": MAX_STOCK } });
  showProductChangesNow();
  const saved = await ProductModel.findById(product._id).lean();
  return Response.json({ product: toAdminProduct(saved ?? product.toObject()) }, { status });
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

type PhotoRow = { images?: string[]; customisation?: { areas?: { spot?: { image?: string | null } | null }[] | null } | null };

// The photo keys a product uses: its photos, and the photos its print places are marked on
const photoKeysOf = (row: PhotoRow) =>
  [...(row.images ?? []), ...(row.customisation?.areas ?? []).map((area) => area.spot?.image ?? "")].flatMap((saved) => productPhotoKey(saved) ?? []);

// Of these photo keys, the ones no product and no order uses, saved as the key or as an older full
// address ending in it, so they can be deleted
async function unusedPhotos(keys: string[]) {
  if (keys.length === 0) return [];
  const anyOf = keys.map((key) => new RegExp(`(?:^|/)${escapeRegex(key)}$`));
  const [products, orderImages] = await Promise.all([
    ProductModel.find(
      { $or: [{ images: { $in: anyOf } }, { "customisation.areas.spot.image": { $in: anyOf } }] },
      { images: 1, "customisation.areas.spot.image": 1 },
    ).lean<PhotoRow[]>(),
    OrderModel.distinct("items.image", { "items.image": { $in: anyOf } }),
  ]);
  const used = new Set([
    ...products.flatMap(photoKeysOf),
    ...orderImages.flatMap((saved) => (typeof saved === "string" ? (productPhotoKey(saved) ?? []) : [])),
  ]);
  return keys.filter((key) => !used.has(key));
}

// Deletes a product for good. Coupons for chosen products stop listing it, and once the answer has
// gone, its photos that no other product and no order uses are deleted from R2 (a failure is
// logged). Carts that hold it show it as no longer available. false when there's no such product.
export async function deleteProduct(id: string) {
  if (!OBJECT_ID.test(id)) return false;
  await requireDatabase();
  const product = await ProductModel.findOneAndDelete({ _id: id }).select({ images: 1, "customisation.areas.spot.image": 1 }).lean<PhotoRow>();
  if (!product) return false;
  await CouponModel.updateMany({ products: id }, { $pull: { products: id } });
  const keys = [...new Set(photoKeysOf(product))];
  after(async () => {
    try {
      await deleteStoredFiles(await unusedPhotos(keys));
    } catch (error) {
      console.error(`Couldn't delete the photos of deleted product ${id}:`, error);
    }
  });
  return true;
}
