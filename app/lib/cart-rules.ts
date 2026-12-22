// How the cart works, kept in one place so the numbers are easy to change. Shared with the
// browser, so it holds nothing private.

import type { ProductReturns } from "./product-view";

// The most of one item (a product in one size) a cart can hold
export const MAX_QUANTITY = 10;
// The most different items a cart can hold
export const MAX_CART_ITEMS = 20;

const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

// 1299 as "₹1,299"
export function formatRupees(amount: number) {
  return rupees.format(amount);
}

// An item's key in the cart: a product in one size
export const cartItemKey = (item: { productId: string; size: string }) => `${item.productId}:${item.size}`;

// An item in the cart, with what the cart page shows. Prices are per piece, in rupees.
export type CartItemView = {
  productId: string;
  // Its page's part of the address
  slug: string;
  name: string;
  colour: string | null;
  image: string | null;
  size: string;
  // The sizes it comes in, to switch between
  sizes: string[];
  quantity: number;
  price: number;
  // The price before the discount; the same as price when there's none
  mrp: number;
  // The product's shipping fee, counted once per order (see shippingFor); 0 when it ships free
  shippingFee: number;
  // How it can be sent back after delivery, copied onto the order; null when the product has no policy yet
  returns: ProductReturns | null;
};

// What shipping costs for these items: each product's shipping fee, counted once however many
// pieces or sizes of it there are. Five T-shirts with a ₹50 fee cost ₹50 to ship, not ₹250.
export function shippingFor(items: { productId: string; shippingFee: number }[]) {
  const fees = new Map<string, number>();
  for (const item of items) fees.set(item.productId, Math.max(fees.get(item.productId) ?? 0, item.shippingFee));
  return [...fees.values()].reduce((total, fee) => total + fee, 0);
}

// An item that can't be bought any more: the product was taken down, or no longer comes in that size
export type UnavailableItemView = {
  productId: string;
  size: string;
  // null when the product is gone altogether
  name: string | null;
};
