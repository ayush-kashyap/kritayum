import "server-only";
import { Error as MongooseError, type Types } from "mongoose";
import { cookies } from "next/headers";
import { cache } from "react";
import { cartItemKey, shippingFor, type CartItemView, type UnavailableItemView } from "@/app/lib/cart-rules";
import {
  decodeGuestCart,
  encodeGuestCart,
  isCartProblem,
  mergeLines,
  type CartLine,
  type CartProblem,
} from "@/app/lib/cart-lines";
import { isDatabaseUnavailable, isDuplicateKeyError, requireDatabase } from "@/app/lib/db";
import { unavailableResponse } from "@/app/lib/http";
import { firstPhoto, readReturns } from "@/app/lib/product-view";
import { getCurrentUser } from "@/app/lib/session";
import { CartModel } from "@/app/models/cart";
import { OrderModel } from "@/app/models/order";
import { ProductModel } from "@/app/models/product";

// Where carts are kept: a signed-in customer's with their account, a guest's in this cookie.
// Signing in moves the guest's items into the account's cart.
const GUEST_CART_COOKIE = "cart";
const GUEST_CART_DAYS = 30;

async function guestLines() {
  return decodeGuestCart((await cookies()).get(GUEST_CART_COOKIE)?.value);
}

async function saveGuestLines(lines: CartLine[]) {
  const cookieStore = await cookies();
  if (lines.length === 0) {
    cookieStore.delete(GUEST_CART_COOKIE);
    return;
  }
  cookieStore.set(GUEST_CART_COOKIE, encodeGuestCart(lines), {
    httpOnly: true,
    // HTTPS only once deployed; plain http://localhost keeps working in development
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: GUEST_CART_DAYS * 24 * 60 * 60,
  });
}

async function accountLines(userId: Types.ObjectId): Promise<CartLine[]> {
  await requireDatabase();
  const cart = await CartModel.findOne({ user: userId }, { items: 1 }).lean();
  return (cart?.items ?? []).map((item) => ({ productId: String(item.product), size: item.size, quantity: item.quantity }));
}

export type Cart = {
  signedIn: boolean;
  items: CartItemView[];
  unavailable: UnavailableItemView[];
  // Totals of the items that can be bought, in rupees
  count: number;
  totalMrp: number;
  discount: number;
  subtotal: number;
  // What shipping costs: each product's shipping fee, once (see shippingFor), or nothing on the
  // customer's first order
  delivery: number;
  // The shipping fees waived because it's the customer's first order; 0 otherwise
  shippingWaived: number;
  total: number;
};

// The visitor's cart, with names, photos and prices from the shop. Cached for the request, so
// the header and the cart page share one lookup. Visitors with no cart cost no database lookup.
export const getCart = cache(async (): Promise<Cart> => {
  const user = await getCurrentUser();
  const lines = user ? await accountLines(user._id) : await guestLines();

  const products = new Map<string, Awaited<ReturnType<typeof findProducts>>[number]>();
  if (lines.length > 0) {
    for (const product of await findProducts(lines.map((line) => line.productId))) products.set(String(product._id), product);
  }

  const items: CartItemView[] = [];
  const unavailable: UnavailableItemView[] = [];
  for (const line of lines) {
    const product = products.get(line.productId);
    if (!product?.visible || !product.sizes.includes(line.size)) {
      unavailable.push({ productId: line.productId, size: line.size, name: product?.name ?? null });
      continue;
    }
    items.push({
      productId: line.productId,
      slug: product.slug,
      name: product.name,
      colour: product.colour ?? null,
      image: firstPhoto(product.images),
      size: line.size,
      sizes: product.sizes,
      quantity: line.quantity,
      price: product.price,
      mrp: Math.max(product.mrp ?? product.price, product.price),
      shippingFee: product.shippingFee ?? 0,
      returns: readReturns(product),
    });
  }

  const sum = (amount: (item: CartItemView) => number) => items.reduce((total, item) => total + amount(item), 0);
  const subtotal = sum((item) => item.price * item.quantity);
  const totalMrp = sum((item) => item.mrp * item.quantity);
  const count = sum((item) => item.quantity);
  const fees = shippingFor(items);
  // Shipping is free on a customer's first order (the home page's offer). Guests see the fees until
  // they sign in.
  const waived = user && fees > 0 && (await isFirstOrder(user._id)) ? fees : 0;
  const delivery = fees - waived;
  return {
    signedIn: Boolean(user),
    items,
    unavailable,
    count,
    totalMrp,
    discount: totalMrp - subtotal,
    subtotal,
    delivery,
    shippingWaived: waived,
    total: subtotal + delivery,
  };
});

// Whether the customer has no order yet. Orders waiting for an online payment and cancelled ones
// don't count: they were never delivered.
async function isFirstOrder(userId: Types.ObjectId) {
  await requireDatabase();
  return !(await OrderModel.exists({ user: userId, status: { $nin: ["awaiting-payment", "cancelled"] } }));
}

async function findProducts(ids: string[]) {
  await requireDatabase();
  return ProductModel.find(
    { _id: { $in: ids } },
    { slug: 1, name: 1, colour: 1, images: 1, price: 1, mrp: 1, shippingFee: 1, sizes: 1, visible: 1, returnPolicy: 1, returnDays: 1, returnNote: 1 },
  ).lean();
}

// The product, if it can be bought in this size; null when it's gone, hidden or doesn't come in that size
export async function findBuyableProduct(productId: string, size: string) {
  await requireDatabase();
  const product = await ProductModel.findOne({ _id: productId, visible: true }, { sizes: 1 }).lean();
  return product?.sizes.includes(size) ? product : null;
}

type CartChange = (lines: CartLine[]) => CartLine[] | CartProblem;

// Saves a change to an account's cart. Two changes at the same moment can't undo each other:
// the one that loses is worked out again on top of the other.
async function changeAccountCart(userId: Types.ObjectId, change: CartChange): Promise<CartProblem | null> {
  await requireDatabase();
  for (let attempt = 0; attempt < 3; attempt++) {
    const cart = (await CartModel.findOne({ user: userId })) ?? new CartModel({ user: userId, items: [] });
    const lines = cart.items.map((item) => ({ productId: String(item.product), size: item.size, quantity: item.quantity }));
    const next = change(lines);
    if (isCartProblem(next)) return next;
    cart.set(
      "items",
      next.map((line) => ({ product: line.productId, size: line.size, quantity: line.quantity })),
    );
    try {
      await cart.save();
      return null;
    } catch (error) {
      // VersionError: changed since it was read. Duplicate key: another request created the cart first.
      if (error instanceof MongooseError.VersionError || isDuplicateKeyError(error)) continue;
      throw error;
    }
  }
  throw new Error("The cart kept changing while a change was being saved");
}

// Changes the visitor's cart, wherever it's kept. Returns why it couldn't, or null once saved.
export async function changeCart(change: CartChange): Promise<CartProblem | null> {
  const user = await getCurrentUser();
  if (user) return changeAccountCart(user._id, change);

  const next = change(await guestLines());
  if (isCartProblem(next)) return next;
  await saveGuestLines(next);
  return null;
}

// Called on signing in: the items the customer added as a guest join their account's cart
export async function moveGuestCartToAccount(userId: Types.ObjectId) {
  const guest = await guestLines();
  if (guest.length === 0) return;
  await changeAccountCart(userId, (lines) => mergeLines(lines, guest));
  await saveGuestLines([]);
}

// Called once an order is placed: what it bought leaves the customer's cart. Anything added since
// stays. A customer with no cart, such as one whose account has since been deleted, is left alone.
export async function removeFromAccountCart(userId: Types.ObjectId, bought: { productId: string; size: string }[]) {
  await requireDatabase();
  if (!(await CartModel.exists({ user: userId }))) return;
  const keys = new Set(bought.map(cartItemKey));
  await changeAccountCart(userId, (lines) => lines.filter((line) => !keys.has(cartItemKey(line))));
}

// Called when an account is deleted
export async function deleteAccountCart(userId: Types.ObjectId) {
  await CartModel.deleteOne({ user: userId });
}

export function cartProblemResponse(problem: CartProblem) {
  return Response.json({ error: problem.error, reason: problem.reason }, { status: problem.status });
}

// Runs a cart request and turns failures into answers the cart page can show
export async function withCart(run: () => Promise<Response>): Promise<Response> {
  try {
    return await run();
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      return unavailableResponse("We can't update your cart right now. Try again in a few minutes.");
    }
    console.error("Cart request failed:", error);
    return Response.json({ error: "Something went wrong. Try again in a moment." }, { status: 500 });
  }
}
