import "server-only";
import { isDatabaseUnavailable, requireDatabase } from "@/app/lib/db";
import { CategoryModel } from "@/app/models/category";
import { allCategoryPaths, treeFromRows, treeFromSeeds, type CategoryRow, type MenuCategory } from "./category-tree";
import { DEFAULT_CATEGORIES } from "./default-categories";

// Where the categories came from: the database, the built-in menu because none are saved yet,
// or the built-in menu because the database can't be reached
export type CategorySource = "saved" | "built-in" | "database-down";

// Reads the shop's categories. Not cached: the menu (lib/categories.ts) and the proxy keep their own copies.
export async function readCategoryTree(): Promise<{ tree: MenuCategory[]; source: CategorySource }> {
  try {
    await requireDatabase();
    const rows = await CategoryModel.find({ visible: true })
      .select({ name: 1, slug: 1, parent: 1, order: 1, description: 1 })
      .lean<CategoryRow[]>();
    return rows.length > 0
      ? { tree: treeFromRows(rows), source: "saved" }
      : { tree: treeFromSeeds(DEFAULT_CATEGORIES), source: "built-in" };
  } catch (error) {
    if (!isDatabaseUnavailable(error)) throw error;
    return { tree: treeFromSeeds(DEFAULT_CATEGORIES), source: "database-down" };
  }
}

// The proxy's copy of the category page addresses, so it can tell a category page from an
// address with no page at all. Read again a minute after the last read.
const CHECK_EVERY_MS = 60_000;
let known: { paths: Promise<Set<string>>; readAt: number } | undefined;

async function readPaths(): Promise<Set<string>> {
  try {
    return new Set(allCategoryPaths((await readCategoryTree()).tree));
  } catch (error) {
    // Something unexpected: the built-in menu's addresses keep the site working, and it's tried again next time
    console.error("Couldn't read the category addresses:", error);
    known = undefined;
    return new Set(allCategoryPaths(treeFromSeeds(DEFAULT_CATEGORIES)));
  }
}

export async function isCategoryPath(path: string): Promise<boolean> {
  if (!known || Date.now() - known.readAt > CHECK_EVERY_MS) known = { paths: readPaths(), readAt: Date.now() };
  return (await known.paths).has(path);
}
