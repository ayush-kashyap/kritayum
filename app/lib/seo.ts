import "server-only";
import type { Metadata } from "next";
import logo from "@/app/assets/logo.png";
import shareImage from "@/app/assets/share-image.jpg";
import { ORDERS_EMAIL, SUPPORT_EMAIL } from "./site";

// What search engines and link previews read about the shop: its address, the picture shared links
// show, and the structured data (JSON-LD) pages add for search results.

// The site's address from SITE_URL (like https://kritayum.in), or null when it isn't set or isn't a
// full address. Unlike siteOrigin() (site-origin.ts), it never reads the request, so prebuilt pages
// and their metadata can use it.
export function configuredOrigin(): string | null {
  const configured = process.env.SITE_URL?.trim();
  if (!configured) return null;
  try {
    return new URL(configured).origin;
  } catch {
    return null;
  }
}

// A full address for a path on the site, for structured data. Just the path while SITE_URL isn't
// set: search engines read it against the page's own address.
export const absoluteUrl = (path: string) => `${configuredOrigin() ?? ""}${path}`;

// The picture link previews show for pages without one of their own: the photo beside the sign-in form
export const SHARE_IMAGE = { url: shareImage.src, width: shareImage.width, height: shareImage.height, alt: "Kritayum" };

// What every page's link preview shares. A page that sets openGraph replaces all of it (Next.js
// merges metadata one level deep), so it starts from this.
export const OPEN_GRAPH: NonNullable<Metadata["openGraph"]> = { siteName: "Kritayum", type: "website", images: [SHARE_IMAGE] };

// Structured data for a <script type="application/ld+json">. "<" is written as \u003c, so text
// from the database can't close the script tag.
export const jsonLd = (data: object) => JSON.stringify(data).replace(/</g, "\\u003c");

// The trail under Home, as a BreadcrumbList that matches the breadcrumb on the page
export function breadcrumbJsonLd(steps: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [{ name: "Home", path: "/" }, ...steps].map((step, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: step.name,
      item: absoluteUrl(step.path),
    })),
  };
}

// The shop and its site, for the home page: its name, logo and contact emails, and its search
export function homeJsonLd() {
  const home = absoluteUrl("/");
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${home}#organization`,
        name: "Kritayum",
        url: home,
        logo: absoluteUrl(logo.src),
        contactPoint: [
          { "@type": "ContactPoint", contactType: "customer support", email: SUPPORT_EMAIL },
          { "@type": "ContactPoint", contactType: "bulk orders", email: ORDERS_EMAIL },
        ],
      },
      {
        "@type": "WebSite",
        "@id": `${home}#website`,
        name: "Kritayum",
        url: home,
        publisher: { "@id": `${home}#organization` },
        potentialAction: {
          "@type": "SearchAction",
          target: { "@type": "EntryPoint", urlTemplate: `${absoluteUrl("/search")}?q={search_term_string}` },
          "query-input": "required name=search_term_string",
        },
      },
    ],
  };
}
