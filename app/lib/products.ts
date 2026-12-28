import "server-only";
import { cacheLife, cacheTag, revalidateTag } from "next/cache";
import { readCustomisation } from "@/app/lib/custom-print";
import { readStock, soldOut } from "@/app/lib/stock";
import { isDatabaseUnavailable, requireDatabase } from "@/app/lib/db";
import { ProductModel } from "@/app/models/product";
import { CATEGORY_SLUG, shopListAt } from "./category-tree";
import { firstPhoto, percentOff, readReturns, showablePhotos, type ProductCardView, type ProductPageView } from "./product-view";
import { SPEC_FIELDS, specsFrom, type SpecField } from "./product-specs";
import { SAMPLE_PRODUCTS } from "./sample-products";
import { sizeChartFor, type SizeChart } from "./size-chart";

// The cached products' tag, on the home page's products, every product page and every category page.
// A change made some other way than the admin panel, such as straight in the database, shows within
// about a minute.
export const PRODUCTS_TAG = "products";

// Called by the admin panel after it adds, changes or deletes a product: the next visit to the
// home page, a product page or a category page reads the products again, rather than showing the old
// ones while it does
// One product's own cache tag, for changes to its stock, which touch only its page
export const productTag = (id: string) => `product:${id}`;

export function showProductChangesNow() {
  revalidateTag(PRODUCTS_TAG, { expire: 0 });
}

// How many cards each home page section shows
const NEW_ARRIVALS = 8;
const ON_SALE = 4;

export type HomeProducts =
  | {
      status: "ok";
      // The newest products first
      newArrivals: ProductCardView[];
      // The biggest discounts first. Empty when nothing is on sale.
      onSale: ProductCardView[];
    }
  | { status: "database-down" };

type ProductRow = {
  _id: unknown;
  slug: string;
  name: string;
  colour?: string | null;
  images?: string[];
  price: number;
  mrp?: number | null;
  customisation?: Parameters<typeof readCustomisation>[0];
  sizes?: string[];
  trackStock?: boolean | null;
  stock?: { size: string; quantity: number }[] | null;
};

const CARD_FIELDS = { slug: 1, name: 1, colour: 1, images: 1, price: 1, mrp: 1, customisation: 1, sizes: 1, trackStock: 1, stock: 1 };

function toCard(row: ProductRow): ProductCardView {
  return {
    id: String(row._id),
    slug: row.slug,
    name: row.name,
    colour: row.colour ?? null,
    image: firstPhoto(row.images ?? []),
    price: row.price,
    mrp: Math.max(row.mrp ?? row.price, row.price),
    customisable: readCustomisation(row.customisation) !== null,
    soldOut: soldOut(readStock(row, row.sizes ?? [])),
  };
}

// Visible products whose price is below their MRP
const ON_SALE_FILTER = { visible: true, $expr: { $gt: ["$mrp", "$price"] } };

// Products on sale, the biggest discount first
function onSaleRows(limit: number) {
  return ProductModel.aggregate<ProductRow>([
    { $match: ON_SALE_FILTER },
    // The share of the MRP the customer pays: the smaller, the bigger the discount
    { $addFields: { paidShare: { $divide: ["$price", "$mrp"] } } },
    { $sort: { paidShare: 1, createdAt: -1, _id: -1 } },
    { $limit: limit },
    { $project: CARD_FIELDS },
  ]);
}

function samplesForHome(): HomeProducts {
  const onSale = SAMPLE_PRODUCTS.filter((product) => product.mrp > product.price)
    .sort((a, b) => percentOff(b.price, b.mrp) - percentOff(a.price, a.mrp))
    .slice(0, ON_SALE);
  return { status: "ok", newArrivals: SAMPLE_PRODUCTS.slice(0, NEW_ARRIVALS), onSale };
}

// The products the home page shows. Kept in Next.js's cache and built into the page, so showing
// it costs no database trip. It's read again a minute after the last read, or at once when
// PRODUCTS_TAG is revalidated. Only visible products are shown.
export async function getHomeProducts(): Promise<HomeProducts> {
  "use cache";
  cacheTag(PRODUCTS_TAG);
  // The same while the database is down, so it's asked again within a minute
  cacheLife("minutes");
  try {
    await requireDatabase();
    const [newest, onSale] = await Promise.all([
      ProductModel.find({ visible: true }, CARD_FIELDS)
        .sort({ createdAt: -1, _id: -1 })
        .limit(NEW_ARRIVALS)
        .lean<ProductRow[]>(),
      onSaleRows(ON_SALE),
    ]);
    // No products yet: the samples show until the first one is added, but never on the live site,
    // which shows its empty sections instead
    if (newest.length === 0) {
      return process.env.NODE_ENV === "production" ? { status: "ok", newArrivals: [], onSale: [] } : samplesForHome();
    }
    return { status: "ok", newArrivals: newest.map(toCard), onSale: onSale.map(toCard) };
  } catch (error) {
    if (!isDatabaseUnavailable(error)) throw error;
    return { status: "database-down" };
  }
}

// ---------- Product pages ----------

export type ProductPageResult =
  | { status: "ok"; product: ProductPageView }
  // No visible product has this slug: there never was one, it was deleted, or it's hidden
  | { status: "not-found" }
  | { status: "database-down" };

type ProductPageRow = ProductRow & Partial<Record<SpecField, string | null>> & {
  sizes: string[];
  sizeChart?: SizeChart | null;
  category?: string | null;
  description?: string | null;
  packOf?: number | null;
  care?: string | null;
  countryOfOrigin?: string | null;
  returnPolicy?: string | null;
  returnDays?: number | null;
  returnNote?: string | null;
  shippingFee?: number | null;
  customisation?: Parameters<typeof readCustomisation>[0];
};

const PAGE_FIELDS = {
  ...CARD_FIELDS,
  sizes: 1,
  sizeChart: 1,
  category: 1,
  description: 1,
  ...Object.fromEntries(SPEC_FIELDS.map((field) => [field, 1])),
  packOf: 1,
  care: 1,
  countryOfOrigin: 1,
  returnPolicy: 1,
  returnDays: 1,
  returnNote: 1,
  shippingFee: 1,
  customisation: 1,
};

function toPageView(row: ProductPageRow): ProductPageView {
  return {
    id: String(row._id),
    slug: row.slug,
    name: row.name,
    colour: row.colour ?? null,
    photos: showablePhotos(row.images ?? []),
    price: row.price,
    mrp: Math.max(row.mrp ?? row.price, row.price),
    shippingFee: row.shippingFee ?? 0,
    sizes: row.sizes,
    sizeChart: sizeChartFor(row.sizeChart, row.sizes, { forShop: true }),
    category: row.category ?? null,
    description: row.description ?? "",
    ...specsFrom(row),
    packOf: row.packOf ?? null,
    care: row.care ?? "",
    countryOfOrigin: row.countryOfOrigin || "India",
    returns: readReturns(row),
    customisation: readCustomisation(row.customisation),
    stock: readStock(row, row.sizes),
  };
}

// The product a product page shows. Kept in Next.js's cache like the home page's products, so a
// visit costs no database trip, and read again a minute after the last read or at once when
// PRODUCTS_TAG is revalidated. Hidden products have no page.
export async function getProductPage(slug: string): Promise<ProductPageResult> {
  "use cache";
  cacheTag(PRODUCTS_TAG);
  // The same while the database is down, so it's asked again within a minute
  cacheLife("minutes");
  // No product's slug looks like this (see the product model), so there's nothing to look up
  if (slug.length > 120 || !CATEGORY_SLUG.test(slug)) return { status: "not-found" };
  try {
    await requireDatabase();
    const row = await ProductModel.findOne({ slug, visible: true }, PAGE_FIELDS).lean<ProductPageRow>();
    if (!row) return { status: "not-found" };
    // Orders taking from its stock refresh only this page
    cacheTag(productTag(String(row._id)));
    return { status: "ok", product: toPageView(row) };
  } catch (error) {
    if (!isDatabaseUnavailable(error)) throw error;
    return { status: "database-down" };
  }
}

// How many products "You may also like" shows: one row on wide screens
const RELATED = 4;

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Other products for a product page: from the same category first, then from the same department
// (Women, Men...), newest first. Products without a category get the newest. Cached like the
// product. Empty while the database is down, as the page is complete without them.
export async function getRelatedProducts(productId: string, category: string | null): Promise<ProductCardView[]> {
  "use cache";
  cacheTag(PRODUCTS_TAG);
  cacheLife("minutes");
  try {
    await requireDatabase();
    const newest = (filter: object, notIds: unknown[], limit: number) =>
      ProductModel.find({ ...filter, visible: true, _id: { $nin: notIds } }, CARD_FIELDS)
        .sort({ createdAt: -1, _id: -1 })
        .limit(limit)
        .lean<ProductRow[]>();

    const rows = category ? await newest({ category }, [productId], RELATED) : [];
    if (rows.length < RELATED) {
      // "/women/western-wear/tops" is in the department "women"
      const department = category?.split("/")[1];
      const wider = department ? { category: { $regex: `^/${escapeRegex(department)}/` } } : {};
      rows.push(...(await newest(wider, [productId, ...rows.map((row) => row._id)], RELATED - rows.length)));
    }
    return rows.map(toCard);
  } catch (error) {
    if (!isDatabaseUnavailable(error)) throw error;
    return [];
  }
}

// ---------- Category pages ----------

// How many products a page of a category shows: 15 full rows of 4. "Show more" adds a page at a
// time, up to CATEGORY_MAX_PAGES.
export const CATEGORY_PAGE_LIMIT = 60;
export const CATEGORY_MAX_PAGES = 5;

export type CategoryProducts =
  | {
      status: "ok";
      // The newest first, or on Sale the biggest discount first. The first `pages` pages of them.
      products: ProductCardView[];
      // How many there are in all
      total: number;
    }
  | { status: "database-down" };

// The visible products a category page shows: those listed in the category or anywhere under it
// (/men takes in /men/topwear/t-shirts, and /men/topwear/t-shirts only its own), or the shop's own
// list for Newly Arrived and Sale. pages is how many pages of them, from the first. Cached like the
// home page's products, and read again at once when PRODUCTS_TAG is revalidated, so a product added,
// moved or hidden in the admin panel shows straight away.
export async function getCategoryProducts(path: string, pages: number): Promise<CategoryProducts> {
  "use cache";
  cacheTag(PRODUCTS_TAG);
  // The same while the database is down, so it's asked again within a minute
  cacheLife("minutes");
  const limit = Math.min(Math.max(Math.trunc(pages) || 1, 1), CATEGORY_MAX_PAGES) * CATEGORY_PAGE_LIMIT;
  try {
    await requireDatabase();
    const list = shopListAt(path);
    if (list === "on-sale") {
      const [rows, total] = await Promise.all([onSaleRows(limit), ProductModel.countDocuments(ON_SALE_FILTER)]);
      return { status: "ok", products: rows.map(toCard), total };
    }
    // Anchored at the start, so it uses the category index
    const filter = list === "newest" ? { visible: true } : { visible: true, category: { $regex: `^${escapeRegex(path)}(?:/|$)` } };
    const [rows, total] = await Promise.all([
      ProductModel.find(filter, CARD_FIELDS).sort({ createdAt: -1, _id: -1 }).limit(limit).lean<ProductRow[]>(),
      ProductModel.countDocuments(filter),
    ]);
    return { status: "ok", products: rows.map(toCard), total };
  } catch (error) {
    if (!isDatabaseUnavailable(error)) throw error;
    return { status: "database-down" };
  }
}

// How many product pages are built ahead of time, newest first. The rest are built on their first visit.
const PREBUILT_PAGES = 50;

// The slugs of the newest products, for building their pages ahead of time. None while the
// database can't be reached: every page is then built on its first visit.
export async function productSlugsToPrebuild(): Promise<string[]> {
  try {
    await requireDatabase();
    const rows = await ProductModel.find({ visible: true }, { slug: 1 })
      .sort({ createdAt: -1, _id: -1 })
      .limit(PREBUILT_PAGES)
      .lean<{ slug: string }[]>();
    return rows.map((row) => row.slug);
  } catch (error) {
    if (!isDatabaseUnavailable(error)) throw error;
    return [];
  }
}

// The most products the sitemap lists, newest first. A sitemap holds 50,000 addresses at most.
const SITEMAP_PRODUCTS = 10_000;

// Every visible product's slug and when it last changed, for the sitemap. Cached like the products,
// so the sitemap costs no database trip; null while the database can't be reached, asked again
// within a minute.
export async function productsForSitemap(): Promise<{ slug: string; updatedAt: string | null }[] | null> {
  "use cache";
  cacheTag(PRODUCTS_TAG);
  try {
    await requireDatabase();
    const rows = await ProductModel.find({ visible: true }, { slug: 1, updatedAt: 1 })
      .sort({ createdAt: -1, _id: -1 })
      .limit(SITEMAP_PRODUCTS)
      .lean<{ slug: string; updatedAt?: Date | null }[]>();
    cacheLife("hours");
    return rows.map((row) => ({ slug: row.slug, updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null }));
  } catch (error) {
    if (!isDatabaseUnavailable(error)) throw error;
    cacheLife("minutes");
    return null;
  }
}
