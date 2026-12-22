import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { readCategoryTree } from "./category-store";
import type { MenuCategory } from "./category-tree";

// For clearing the cached menu at once with revalidateTag, such as after an edit in a future admin page
export const CATEGORIES_TAG = "categories";

// The shop's categories, for the header menu and the category pages. Kept in Next.js's cache and
// built into the pages, so showing the menu costs no database trip. It's read again every
// 5 minutes, so a change in the database shows within that.
export async function getCategoryTree(): Promise<MenuCategory[]> {
  "use cache";
  cacheTag(CATEGORIES_TAG);
  const { tree, source } = await readCategoryTree();
  // While the database is down, the built-in menu shows and the database is asked again within a minute
  if (source === "database-down") cacheLife("minutes");
  else cacheLife({ revalidate: 300 });
  return tree;
}
