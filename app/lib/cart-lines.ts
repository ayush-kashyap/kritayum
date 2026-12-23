import "server-only";
import { MAX_CART_ITEMS, MAX_QUANTITY } from "@/app/lib/cart-rules";

// The cart's contents as stored: a product in one size, and how many. The same whether the
// cart is kept with an account or in a guest's browser. Newest first. design: the id of the
// customer's own design for a custom print (see app/lib/designs.ts); only signed-in customers'
// carts have them, and the same product and size with another design, or none, is another item.
export type CartLine = { productId: string; size: string; quantity: number; design?: string };

// Which item a change is about
export type CartItemId = { productId: string; size: string; design?: string | null };

// Why a change can't be made, with the answer to send
export type CartProblem = { problem: true; status: number; reason: string; error: string };

const sameItem = (line: CartLine, { productId, size, design }: CartItemId) =>
  line.productId === productId && line.size === size && (line.design ?? null) === (design ?? null);

function cartProblem(status: number, reason: string, error: string): CartProblem {
  return { problem: true, status, reason, error };
}

// The line in the cart for this item, if it's there
export const findLine = (lines: CartLine[], item: CartItemId) => lines.find((line) => sameItem(line, item));

// Why more of a product's size can't go in the cart: its stock (null when not counted) is less than
// the pieces of that size already in it, besides `except`, and the `wanted` more. null when there's room.
export function overStock(lines: CartLine[], { productId, size }: { productId: string; size: string }, wanted: number, left: number | null, except?: CartLine) {
  if (left === null) return null;
  const inCart = lines.filter((line) => line !== except && line.productId === productId && line.size === size).reduce((total, line) => total + line.quantity, 0);
  if (inCart + wanted <= left) return null;
  if (left <= 0) return cartProblem(409, "sold-out", `Size ${size} is sold out.`);
  const pieces = left === 1 ? "Only 1 is left" : `Only ${left} are left`;
  return cartProblem(409, "not-enough-stock", inCart > 0 ? `${pieces} in size ${size}, and your cart already has ${inCart}.` : `${pieces} in size ${size}.`);
}

export function isCartProblem(value: CartLine[] | CartProblem): value is CartProblem {
  return "problem" in value;
}

export const OBJECT_ID = /^[a-f\d]{24}$/;
export const isQuantity = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 1 && (value as number) <= MAX_QUANTITY;

// Puts more of an item in the cart. One already there gets more, up to the limit.
export function addLine(lines: CartLine[], item: CartLine): CartLine[] | CartProblem {
  const existing = lines.find((line) => sameItem(line, item));
  if (existing) {
    if (existing.quantity >= MAX_QUANTITY) {
      return cartProblem(400, "max-quantity", `You already have ${MAX_QUANTITY} of this item in your cart, the most you can buy at once.`);
    }
    const quantity = Math.min(existing.quantity + item.quantity, MAX_QUANTITY);
    return lines.map((line) => (line === existing ? { ...line, quantity } : line));
  }
  if (lines.length >= MAX_CART_ITEMS) {
    return cartProblem(400, "cart-full", `Your cart is full: it holds up to ${MAX_CART_ITEMS} items. Remove one to add another.`);
  }
  return [{ ...item }, ...lines];
}

// Changes an item's quantity or size. Switching to a size that's already in the cart joins the two.
export function changeLine(
  lines: CartLine[],
  item: CartItemId,
  change: { quantity?: number; newSize?: string },
): CartLine[] | CartProblem {
  const current = lines.find((line) => sameItem(line, item));
  if (!current) {
    return cartProblem(404, "not-in-cart", "That item isn't in your cart any more. Reload the page to see your cart.");
  }
  const quantity = change.quantity ?? current.quantity;
  const newSize = change.newSize ?? item.size;
  if (newSize === item.size) return lines.map((line) => (line === current ? { ...line, quantity } : line));

  const other = lines.find((line) => sameItem(line, { ...item, size: newSize }));
  if (!other) return lines.map((line) => (line === current ? { ...line, size: newSize, quantity } : line));
  return lines
    .filter((line) => line !== current)
    .map((line) => (line === other ? { ...line, quantity: Math.min(line.quantity + quantity, MAX_QUANTITY) } : line));
}

// Takes an item out. Already gone is fine: the cart ends up as asked.
export function removeLine(lines: CartLine[], item: CartItemId) {
  return lines.filter((line) => !sameItem(line, item));
}

// A guest's cart joining their account's when they sign in. What they just added comes first;
// an item in both gets both quantities, up to the limit. Past the item limit, the oldest go.
export function mergeLines(account: CartLine[], guest: CartLine[]) {
  let merged = account;
  for (const line of [...guest].reverse()) {
    const existing = merged.find((item) => sameItem(item, line));
    merged = existing
      ? merged.map((item) => (item === existing ? { ...item, quantity: Math.min(item.quantity + line.quantity, MAX_QUANTITY) } : item))
      : [{ ...line }, ...merged];
  }
  return merged.slice(0, MAX_CART_ITEMS);
}

// A guest's cart as a cookie value: [productId, size, quantity] for each item, as base64url JSON.
// It holds no prices, so a changed cookie can't change what anything costs. Guests have no designs.
export function encodeGuestCart(lines: CartLine[]) {
  return Buffer.from(
    JSON.stringify(lines.filter((line) => !line.design).map((line) => [line.productId, line.size, line.quantity])),
  ).toString("base64url");
}

// Reads the cookie back, keeping only well-formed items, so a damaged or edited cookie can't break the cart
export function decodeGuestCart(value: string | undefined): CartLine[] {
  if (!value) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const lines: CartLine[] = [];
  for (const entry of parsed) {
    if (!Array.isArray(entry) || entry.length !== 3) continue;
    const [productId, size, quantity] = entry;
    if (typeof productId !== "string" || !OBJECT_ID.test(productId)) continue;
    if (typeof size !== "string" || size.length === 0 || size.length > 30) continue;
    if (!isQuantity(quantity)) continue;
    if (lines.some((line) => sameItem(line, { productId, size }))) continue;
    lines.push({ productId, size, quantity });
  }
  return lines.slice(0, MAX_CART_ITEMS);
}
