import type { MetadataRoute } from "next";
import { siteOrigin } from "@/app/lib/site-origin";

// Pages that are private, per visitor or not worth a search result: the admin panel, the API,
// accounts, the bag and checkout, sign-in and the links sent by email, and search results
const PRIVATE_PATHS = ["/v1", "/api", "/account", "/checkout", "/cart", "/login", "/set-password", "/team-invite", "/unsubscribe", "/search"];

// /robots.txt: what search engines may crawl, and where the sitemap is
export default async function robots(): Promise<MetadataRoute.Robots> {
  const origin = await siteOrigin();
  return {
    rules: { userAgent: "*", allow: "/", disallow: PRIVATE_PATHS },
    ...(origin ? { sitemap: `${origin}/sitemap.xml` } : {}),
  };
}
