import type { MetadataRoute } from "next";
import { cacheLife, cacheTag } from "next/cache";
import { POLICY_PAGES } from "@/app/(shop)/policies/policy-links";
import { CATEGORIES_TAG, getCategoryTree } from "@/app/lib/categories";
import { allCategoryPaths, menuTopItems } from "@/app/lib/category-tree";
import { PRODUCTS_TAG, productsForSitemap } from "@/app/lib/products";
import { siteOrigin } from "@/app/lib/site-origin";

// /sitemap.xml: the pages search engines should know about. The home page, the help center, the
// policies, every category the menu shows and every visible product.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return sitemapFor((await siteOrigin()) ?? "");
}

// Kept in Next.js's cache with the products and the menu, so it costs no database trip and changes
// with them. While the database is down it lists the built-in menu and no products, and is made
// again within minutes.
async function sitemapFor(origin: string): Promise<MetadataRoute.Sitemap> {
  "use cache";
  cacheTag(PRODUCTS_TAG, CATEGORIES_TAG);
  const [tree, products] = await Promise.all([getCategoryTree(), productsForSitemap()]);
  if (products) cacheLife("hours");
  else cacheLife("minutes");

  const pages = ["/", ...allCategoryPaths(menuTopItems(tree)), "/help", "/policies", ...POLICY_PAGES.map((page) => page.href)];
  return [
    ...pages.map((path) => ({ url: `${origin}${path}` })),
    ...(products ?? []).map(({ slug, updatedAt }) => ({
      url: `${origin}/product/${slug}`,
      ...(updatedAt ? { lastModified: updatedAt } : {}),
    })),
  ];
}
