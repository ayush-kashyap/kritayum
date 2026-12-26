// The admin panel's product form rules, shared by the form in the browser and the API that saves it.
// Holds nothing private.

import type { CustomisationSettings } from "./custom-print";
import type { ProductSpecs } from "./product-specs";
import { imageKey, R2_PUBLIC_URL, type ReturnPolicy } from "./product-view";
import type { SizeChart } from "./size-chart";

// The sizes offered as buttons, in the order they're listed. Others can be typed in.
export const SIZE_PRESETS = ["XS", "S", "M", "L", "XL", "XXL", "3XL", "Free Size"];

export const MAX_SIZES = 20;
export const MAX_PHOTOS = 10;

// The longest each text detail may be, in characters (the specifications' are in product-specs.ts)
export const TEXT_LIMITS = { description: 2000, care: 300, countryOfOrigin: 40, returnNote: 300 } as const;

// The longest a return or exchange window can be, in days from delivery
export const MAX_RETURN_DAYS = 30;

// The highest shipping fee a product can have, in rupees, so a slip of the keyboard isn't charged
export const MAX_SHIPPING_FEE = 5000;

// Photos that can be uploaded, with the file ending each is stored under. All of them can be shown
// by next/image, unlike, say, HEIC photos straight from an iPhone.
export const PHOTO_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
};
export const MAX_PHOTO_MB = 10;
export const MAX_PHOTO_BYTES = MAX_PHOTO_MB * 1024 * 1024;

// Why a file can't be uploaded as a product photo, or null when it can
export function uploadProblem(type: string, size: number) {
  if (!PHOTO_TYPES[type]) return "Upload a JPEG, PNG, WebP or AVIF photo";
  if (size > MAX_PHOTO_BYTES) return `Upload a photo of at most ${MAX_PHOTO_MB} MB`;
  if (size <= 0) return "That photo file is empty";
  return null;
}

// A product as the admin panel shows and edits it, specifications included. Prices are whole rupees.
export type AdminProduct = ProductSpecs & {
  id: string;
  name: string;
  slug: string;
  colour: string;
  price: number;
  // null when there's no discount
  mrp: number | null;
  // Charged once per order however many are bought; null when it ships free
  shippingFee: number | null;
  sizes: string[];
  images: string[];
  // Its category's path in the shop's menu, like /women/western-wear/tops. null for products
  // added before categories.
  category: string | null;
  // Empty when not given
  description: string;
  care: string;
  countryOfOrigin: string;
  // How it can be sent back. null for products added before return policies, until one is chosen.
  returnPolicy: ReturnPolicy | null;
  // Days from delivery, for returns and exchanges
  returnDays: number | null;
  // Conditions, like "Unworn, with tags on". Empty when not given.
  returnNote: string;
  // Pieces in a pack, when given
  packOf: number | null;
  // A row for each of its sizes; null when it has none
  sizeChart: SizeChart | null;
  // Whether its stock is counted, and the pieces left of each of its sizes that has a count saved
  // (a size never given one is left out, so the form asks for it)
  trackStock: boolean;
  stock: Record<string, number>;
  // Whether customers can print their own design on it, where, and for how much
  customisation: CustomisationSettings;
  visible: boolean;
  createdAt: string;
  updatedAt: string;
};

// "Silk Kurta" in "Maroon" as "silk-kurta-maroon", for the product's page address
export function slugFrom(...parts: string[]) {
  return parts
    .join(" ")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120)
    .replace(/-+$/, "");
}

// The bucket key of a product photo (saved as its key, or an older full address), or null when it
// isn't a photo uploaded in the admin panel
export function productPhotoKey(saved: string) {
  const key = imageKey(saved);
  return key?.startsWith("products/") ? key : null;
}

// Why a photo can't be used, or null when it can. Only photos uploaded in the admin panel (to the
// shop's R2 bucket) can be shown: the site refuses anything else.
export function photoProblem(saved: string) {
  if (!R2_PUBLIC_URL) return "Photos can't be shown until uploads are set up.";
  if (saved.length > 500 || !productPhotoKey(saved)) return "The shop can't show this photo: it wasn't uploaded here. Remove it and upload it again.";
  return null;
}
