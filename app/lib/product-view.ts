// How products are shown in lists, such as the home page's cards. Shared with the browser, so it
// holds nothing private.

import type { Customisation } from "./custom-print";
import type { ProductSpecs } from "./product-specs";
import type { SizeStock } from "./stock";
import type { SizeChart } from "./size-chart";

// Where product photos are shown from: the R2 bucket they're uploaded to in the admin panel, by its
// public address, such as https://images.example.com or, while testing, https://pub-….r2.dev.
// Empty until R2 is set up. Fixed when the site is built.
export const R2_PUBLIC_URL = (process.env.NEXT_PUBLIC_R2_PUBLIC_URL ?? "").trim().replace(/\/+$/, "");

// Whether a photo is in the R2 bucket, the only place the site shows product photos from. Keep in
// step with images.remotePatterns in next.config.ts: a photo from anywhere else would stop the page,
// so no photo is shown for it instead.
export function fromPhotoOrigin(url: string) {
  return R2_PUBLIC_URL !== "" && url.startsWith(`${R2_PUBLIC_URL}/`);
}

// The product photos the site can show, in their saved order. Addresses with a "?" or "#" part
// don't match next.config.ts either.
export function showablePhotos(images: string[]) {
  return images.filter((url) => fromPhotoOrigin(url) && !/[?#]/.test(url));
}

// The first of a product's photos the site can show, or null
export function firstPhoto(images: string[]) {
  return showablePhotos(images)[0] ?? null;
}

// A product page's address, from the product's slug
export function productPath(slug: string) {
  return `/product/${slug}`;
}

// A product as its card shows it. Prices are in rupees.
export type ProductCardView = {
  id: string;
  // Its page's part of the address. The built-in samples have no page, so none.
  slug?: string;
  name: string;
  colour: string | null;
  image: string | null;
  price: number;
  // The price before the discount; the same as price when there's none
  mrp: number;
  // Whether customers can print their own design on it
  customisable?: boolean;
  // Whether its stock is counted and none is left in any size
  soldOut?: boolean;
  // Only on the built-in samples shown before the shop has products: the colour their picture is drawn in
  sample?: { swatch: string; darkSwatch: boolean };
};

// How a product can be sent back after delivery, chosen for each product in the admin panel:
// returned within some days, exchanged only (another size, say) within some days, or not at all
// (like custom prints)
export const RETURN_POLICIES = ["return", "exchange", "none"] as const;
export type ReturnPolicy = (typeof RETURN_POLICIES)[number];

export type ProductReturns = {
  policy: ReturnPolicy;
  // Days from delivery, for returns and exchanges; null for "none"
  days: number | null;
  // Conditions in the shop's words, like "Unworn, with tags on". Empty when none.
  note: string;
};

// A product's return policy from its saved fields, or null when none was chosen (or a return or
// exchange has no days, which the product's rules don't allow)
export function readReturns(row: { returnPolicy?: string | null; returnDays?: number | null; returnNote?: string | null }): ProductReturns | null {
  const policy = RETURN_POLICIES.find((known) => known === row.returnPolicy);
  if (!policy) return null;
  const days = policy === "none" ? null : (row.returnDays ?? null);
  if (policy !== "none" && !days) return null;
  return { policy, days, note: row.returnNote ?? "" };
}

const dayCount = (days: number) => `${days} ${days === 1 ? "day" : "days"}`;

// What customers are told about a return policy: a short title for the product page's card, and a
// sentence for its details. The admin panel shows the same, so it's clear what customers will read.
export function returnSummary({ policy, days }: Pick<ProductReturns, "policy" | "days">) {
  if (policy === "return" && days) return { title: `${days}-day returns`, text: `Return it within ${dayCount(days)} of delivery.` };
  if (policy === "exchange" && days) {
    return { title: `${days}-day exchange`, text: `Exchange it within ${dayCount(days)} of delivery. It can't be returned for a refund.` };
  }
  return { title: "No returns", text: "This product can't be returned or exchanged." };
}

// A product as its own page shows it. Prices are in rupees; empty text means none was given.
export type ProductPageView = ProductSpecs & {
  id: string;
  slug: string;
  name: string;
  colour: string | null;
  // Only the ones the site can show, best first
  photos: string[];
  price: number;
  // The price before the discount; the same as price when there's none
  mrp: number;
  // What shipping it costs, once per order however many are bought; 0 when it ships free
  shippingFee: number;
  sizes: string[];
  // A row for each size, in their order; null when it has none
  sizeChart: SizeChart | null;
  // Its category's path in the menu, like /women/western-wear/tops; null for products added before categories
  category: string | null;
  description: string;
  // Pieces in a pack, when given
  packOf: number | null;
  care: string;
  countryOfOrigin: string;
  // null for products added before return policies, until one is chosen for them
  returns: ProductReturns | null;
  // How customers can print their own design on it; null when they can't
  customisation: Customisation | null;
  // Pieces left of each size; null when its stock isn't counted
  stock: SizeStock | null;
};

// 1299 against an MRP of 1999 as 35 (per cent off); 0 when there's no discount
export function percentOff(price: number, mrp: number) {
  return mrp > price ? Math.round(((mrp - price) / mrp) * 100) : 0;
}
