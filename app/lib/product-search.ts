import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { isDatabaseUnavailable, requireDatabase } from "@/app/lib/db";
import { ProductModel } from "@/app/models/product";
import { getCategoryTree } from "./categories";
import { allCategoryPaths, categoryLabel, findCategory, type MenuCategory } from "./category-tree";
import { readCustomisation } from "./custom-print";
import { SPEC_FIELDS } from "./product-specs";
import { firstPhoto, type ProductCardView } from "./product-view";
import { PRODUCTS_TAG } from "./products";
import { searchTerms, termPattern, wholeWordPattern, type SearchSort } from "./search-terms";
import { readStock, soldOut } from "./stock";

// How many results a page of them shows, and how many pages "Show more" goes to
export const SEARCH_PAGE_SIZE = 24;
export const SEARCH_MAX_PAGES = 10;
// The most matches read for one search. Far more than a shopper scrolls through.
const MAX_MATCHES = 500;
// The most categories offered to narrow the results
const MAX_FACETS = 8;

// Where a term is found, and what finding it there is worth. A match on the name counts most.
const FIELD_WEIGHTS: [field: string, weight: number][] = [
  ["name", 10],
  ["colour", 6],
  ["productType", 6],
  ["category", 5],
  ...SPEC_FIELDS.filter((field) => field !== "productType").map((field): [string, number] => [field, 3]),
  ["description", 1],
];
const SEARCHED = FIELD_WEIGHTS.map(([field]) => field);

type SearchRow = Record<string, unknown> & {
  _id: unknown;
  slug: string;
  name: string;
  colour?: string | null;
  images?: string[];
  price: number;
  mrp?: number | null;
  category?: string | null;
  createdAt?: Date;
  customisation?: Parameters<typeof readCustomisation>[0];
  sizes?: string[];
  trackStock?: boolean | null;
  stock?: { size: string; quantity: number }[] | null;
};

export type SearchFacet = { path: string; label: string; count: number };

export type SearchResult =
  | {
      status: "ok";
      // The page's products, best first (or in the order chosen)
      products: ProductCardView[];
      // How many match, in the chosen category when there is one
      total: number;
      // How many match in all, before narrowing to a category
      allTotal: number;
      // The categories the matches are in, most matches first
      facets: SearchFacet[];
      // The category the results are narrowed to, when it's one of the facets
      category: SearchFacet | null;
      hasMore: boolean;
    }
  | { status: "no-terms" }
  | { status: "database-down" };

// Categories whose own name has the term, like "Kurtas" for "kurta", so their products match even
// when the product's own text doesn't say it
function categoriesNamed(tree: MenuCategory[], term: string): string[] {
  const pattern = new RegExp(termPattern(term), "i");
  return allCategoryPaths(tree).filter((path) => pattern.test(findCategory(tree, path)?.category.name ?? ""));
}

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// The visible products that have every word searched for, each in any of the searched fields (or in a
// category named for it), ranked, sorted and narrowed to a category. Cached per search like the other
// product lists, and read again at once when an admin changes a product.
export async function searchProducts(query: string, sort: SearchSort, categoryPath: string | null, page: number): Promise<SearchResult> {
  "use cache";
  cacheTag(PRODUCTS_TAG);
  cacheLife("minutes");
  const terms = searchTerms(query);
  if (terms.length === 0) return { status: "no-terms" };
  try {
    const tree = await getCategoryTree();
    await requireDatabase();
    const filter = {
      visible: true,
      $and: terms.map((term) => {
        const pattern = termPattern(term);
        const named = categoriesNamed(tree, term);
        return {
          $or: [
            ...SEARCHED.map((field) => ({ [field]: { $regex: pattern, $options: "i" } })),
            ...(named.length > 0 ? [{ category: { $regex: `^(?:${named.map(escapeRegex).join("|")})(?:/|$)` } }] : []),
          ],
        };
      }),
    };
    const rows = await ProductModel.find(filter, { ...Object.fromEntries(SEARCHED.map((field) => [field, 1])), slug: 1, images: 1, price: 1, mrp: 1, createdAt: 1, customisation: 1, sizes: 1, trackStock: 1, stock: 1 })
      .sort({ createdAt: -1, _id: -1 })
      .limit(MAX_MATCHES)
      .lean<SearchRow[]>();

    const ranked = rows.map((row) => ({ row, score: scoreOf(row, terms, query, tree) }));
    sortRanked(ranked, sort);

    // The categories the matches are in, by the most specific one each product is listed in
    const counts = new Map<string, number>();
    for (const { row } of ranked) if (row.category) counts.set(row.category, (counts.get(row.category) ?? 0) + 1);
    const facets = [...counts]
      .map(([path, count]) => ({ path, count, label: categoryLabel(tree, path) }))
      .filter((facet): facet is SearchFacet => facet.label !== null)
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
      .slice(0, MAX_FACETS);

    const category = categoryPath ? (facets.find((facet) => facet.path === categoryPath) ?? null) : null;
    const narrowed = category ? ranked.filter(({ row }) => row.category === category.path) : ranked;
    const shown = Math.min(Math.max(1, page), SEARCH_MAX_PAGES) * SEARCH_PAGE_SIZE;
    return {
      status: "ok",
      products: narrowed.slice(0, shown).map(({ row }) => toCard(row)),
      total: narrowed.length,
      allTotal: ranked.length,
      facets,
      category,
      hasMore: narrowed.length > shown && shown < SEARCH_MAX_PAGES * SEARCH_PAGE_SIZE,
    };
  } catch (error) {
    if (!isDatabaseUnavailable(error)) throw error;
    return { status: "database-down" };
  }
}

function toCard(row: SearchRow): ProductCardView {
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

// How well a product matches: each term counts where it's found best, a whole word more than the start
// of one, and the whole search in the name counts extra
function scoreOf(row: SearchRow, terms: string[], query: string, tree: MenuCategory[]) {
  const categoryName = row.category ? (categoryLabel(tree, row.category) ?? "") : "";
  let score = 0;
  for (const term of terms) {
    const start = new RegExp(termPattern(term), "i");
    const whole = new RegExp(wholeWordPattern(term), "i");
    let best = 0;
    for (const [field, weight] of FIELD_WEIGHTS) {
      const value = field === "category" ? `${row.category ?? ""} ${categoryName}` : row[field];
      if (typeof value !== "string" || !start.test(value)) continue;
      best = Math.max(best, weight * (whole.test(value) ? 1.5 : 1));
    }
    score += best;
  }
  if (row.name.toLowerCase().includes(query.toLowerCase())) score += 15;
  return score;
}

const discountOf = (row: SearchRow) => Math.max(0, (row.mrp ?? row.price) - row.price) / Math.max(row.mrp ?? row.price, 1);
const newest = (a: SearchRow, b: SearchRow) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0);

function sortRanked(ranked: { row: SearchRow; score: number }[], sort: SearchSort) {
  const by: Record<SearchSort, (a: { row: SearchRow; score: number }, b: { row: SearchRow; score: number }) => number> = {
    relevance: (a, b) => b.score - a.score || newest(a.row, b.row),
    newest: (a, b) => newest(a.row, b.row),
    "price-asc": (a, b) => a.row.price - b.row.price || b.score - a.score,
    "price-desc": (a, b) => b.row.price - a.row.price || b.score - a.score,
    discount: (a, b) => discountOf(b.row) - discountOf(a.row) || b.score - a.score,
  };
  ranked.sort(by[sort]);
}
