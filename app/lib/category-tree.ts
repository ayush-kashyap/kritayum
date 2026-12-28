import type { CategorySeed } from "./default-categories";

// A category as the menu and the category pages use it. The path is its page's address.
export type MenuCategory = {
  name: string;
  path: string;
  description?: string;
  children: MenuCategory[];
};

// Top item › group › category. Anything saved deeper isn't shown.
export const MAX_CATEGORY_DEPTH = 3;

// The longest each of a category's details may be, in characters
export const CATEGORY_LIMITS = { name: 60, slug: 80, description: 300 } as const;

// A category as the admin panel's menu editor shows it: hidden ones included, with how many products
// are listed in it or under it (hidden products too). The built-in menu, before it's saved, has no ids.
export type AdminMenuCategory = {
  id: string;
  name: string;
  slug: string;
  path: string;
  description: string;
  visible: boolean;
  productCount: number;
  children: AdminMenuCategory[];
};

export type AdminMenu = {
  // "built-in" until it's saved to the database, which it must be before it can be changed
  source: "saved" | "built-in";
  tree: AdminMenuCategory[];
};

// What a slug may be: lowercase letters and digits, with single hyphens between
export const CATEGORY_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// Category pages are built under this route, and shown at their own address without it:
// /category/women/western-wear is shown at /women/western-wear
export const CATEGORY_ROUTE = "/category";

// Top items can't use the address of one of the site's own pages, or they'd hide it.
// Add a new top-level page of the site here.
export const RESERVED_TOP_LEVEL_SLUGS = new Set([
  "account", "api", "cart", "category", "checkout", "help", "login", "policies", "product", "search", "unsubscribe", "v1",
]);

// A category as it's saved in the database
export type CategoryRow = {
  _id: unknown;
  name: string;
  slug: string;
  parent: unknown;
  order: number;
  description?: string;
};

// Builds the tree from the saved categories, each level in its saved order. Starting from the top
// items means a hidden category, which isn't in the rows, takes everything under it out too.
export function treeFromRows(rows: CategoryRow[]): MenuCategory[] {
  const byParent = new Map<string, CategoryRow[]>();
  for (const row of rows) {
    const key = row.parent ? String(row.parent) : "";
    byParent.set(key, [...(byParent.get(key) ?? []), row]);
  }
  const build = (parentKey: string, parentPath: string, depth: number): MenuCategory[] =>
    (byParent.get(parentKey) ?? [])
      .filter((row) => CATEGORY_SLUG.test(row.slug) && !(depth === 1 && RESERVED_TOP_LEVEL_SLUGS.has(row.slug)))
      .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
      .map((row) => {
        const path = `${parentPath}/${row.slug}`;
        return {
          name: row.name,
          path,
          ...(row.description ? { description: row.description } : {}),
          children: depth < MAX_CATEGORY_DEPTH ? build(String(row._id), path, depth + 1) : [],
        };
      });
  return build("", "", 1);
}

export function treeFromSeeds(seeds: CategorySeed[], parentPath = "", depth = 1): MenuCategory[] {
  return seeds.map((seed) => {
    const path = `${parentPath}/${seed.slug}`;
    return {
      name: seed.name,
      path,
      ...(seed.description ? { description: seed.description } : {}),
      children: seed.children && depth < MAX_CATEGORY_DEPTH ? treeFromSeeds(seed.children, path, depth + 1) : [],
    };
  });
}

// The category at a path, with the categories leading to it (itself last), or null
export function findCategory(tree: MenuCategory[], path: string): { category: MenuCategory; trail: MenuCategory[] } | null {
  const walk = (categories: MenuCategory[], trail: MenuCategory[]): { category: MenuCategory; trail: MenuCategory[] } | null => {
    for (const category of categories) {
      if (category.path === path) return { category, trail: [...trail, category] };
      if (path.startsWith(`${category.path}/`)) return walk(category.children, [...trail, category]);
    }
    return null;
  };
  return walk(tree, []);
}

// Whether a product can be listed at this path: a category with nothing under it, below a top item.
// Top items on their own, like Sale or Newly Arrived, are lists the shop puts together itself.
export function isProductCategory(tree: MenuCategory[], path: string) {
  const found = findCategory(tree, path);
  return Boolean(found && found.trail.length > 1 && found.category.children.length === 0);
}

// Top items the shop fills itself, as no product can be listed in a top item (see
// isProductCategory): the built-in menu's Newly Arrived has the newest products, and Sale those
// whose price is below their MRP. They go by address, so changing either's slug in the menu editor
// makes it an ordinary category.
const SHOP_LISTS = { "/newly-arrived": "newest", "/sale": "on-sale" } as const;
export type ShopList = (typeof SHOP_LISTS)[keyof typeof SHOP_LISTS];

export const shopListAt = (path: string): ShopList | null => (Object.hasOwn(SHOP_LISTS, path) ? SHOP_LISTS[path as keyof typeof SHOP_LISTS] : null);

// The top items the menus, the footer and search show: those with categories under them, and the
// shop's own lists. Any other top item can't hold products, so its page would always be empty. It
// shows again once the menu editor gives it a category, and its page still opens at its address.
export const menuTopItems = (tree: MenuCategory[]) => tree.filter((item) => item.children.length > 0 || shopListAt(item.path) !== null);

// "Women › Western Wear › Tops" for /women/western-wear/tops, or null when it isn't in the menu
export function categoryLabel(tree: MenuCategory[], path: string) {
  const found = findCategory(tree, path);
  return found ? found.trail.map((step) => step.name).join(" › ") : null;
}

// Every category's path, for building the category pages ahead of time
export function allCategoryPaths(tree: MenuCategory[]): string[] {
  return tree.flatMap((category) => [category.path, ...allCategoryPaths(category.children)]);
}
