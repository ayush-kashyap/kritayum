import "server-only";
import { Error as MongooseError, type Types } from "mongoose";
import { cookies } from "next/headers";
import { cache } from "react";
import { cartItemKey, shippingFor, type CartItemView, type UnavailableItemView } from "@/app/lib/cart-rules";
import { couponForCart, couponOffers, isFirstOrder } from "@/app/lib/coupons";
import type { CartCoupon, CouponLine, CouponOffer } from "@/app/lib/coupon-rules";
import {
  decodeGuestCart,
  encodeGuestCart,
  isCartProblem,
  mergeLines,
  type CartItemId,
  type CartLine,
  type CartProblem,
} from "@/app/lib/cart-lines";
import { PRINTED_NO_RETURNS, readCustomisation, type DesignView } from "@/app/lib/custom-print";
import { readStock } from "@/app/lib/stock";
import { heldFor, releaseExpiredHolds } from "@/app/lib/stock-holds";
import { findDesigns, toDesignView } from "@/app/lib/designs";
import { isDatabaseUnavailable, isDuplicateKeyError, requireDatabase } from "@/app/lib/db";
import { unavailableResponse, waitText } from "@/app/lib/http";
import { firstPhoto, readReturns } from "@/app/lib/product-view";
import { LIMITS, takeRateLimits } from "@/app/lib/rate-limit";
import { getCurrentUser } from "@/app/lib/session";
import { CartModel } from "@/app/models/cart";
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

// A saved cart item as a line, with its design when it has one
const lineFrom = (item: { product: unknown; size: string; quantity: number; design?: unknown }): CartLine => ({
  productId: String(item.product),
  size: item.size,
  quantity: item.quantity,
  ...(item.design ? { design: String(item.design) } : {}),
});

async function accountCart(userId: Types.ObjectId): Promise<{ lines: CartLine[]; coupon: string | null }> {
  await requireDatabase();
  const cart = await CartModel.findOne({ user: userId }, { items: 1, coupon: 1 }).lean();
  return {
    lines: (cart?.items ?? []).map(lineFrom),
    coupon: cart?.coupon ?? null,
  };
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
  // The coupon the customer applied, with what it takes off or why it can't be used now; null when none
  coupon: CartCoupon | null;
  // subtotal + delivery − the coupon's discount
  total: number;
};

// Whose cart it is: a signed-in customer, or null for a guest
type User = Pick<NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>, "_id"> | null;

// The cart's items with the shop's names, photos and prices, and its totals before any coupon.
// couponLines are the items as coupons see them.
async function priceItems(user: User, lines: CartLine[]) {
  const products = new Map<string, Awaited<ReturnType<typeof findProducts>>[number]>();
  if (lines.length > 0) {
    for (const product of await findProducts(lines.map((line) => line.productId))) products.set(String(product._id), product);
  }
  // Only signed-in customers have designs
  const designIds = lines.flatMap((line) => (line.design ? [line.design] : []));
  const designs = user && designIds.length > 0 ? await findDesigns(user._id, designIds) : new Map();
  // Pieces the customer's own checkout holds while they pay count as theirs (see stock-holds.ts)
  const held = user && lines.length > 0 ? await heldFor(user._id) : new Map<string, number>();

  const items: CartItemView[] = [];
  const couponLines: CouponLine[] = [];
  const unavailable: UnavailableItemView[] = [];
  for (const line of lines) {
    const product = products.get(line.productId);
    const gone = (reason: string | null) =>
      unavailable.push({ productId: line.productId, size: line.size, design: line.design ?? null, name: product?.name ?? null, reason });
    if (!product?.visible || !product.sizes.includes(line.size)) {
      gone(null);
      continue;
    }
    const counted = readStock(product, product.sizes);
    const stock = counted
      ? Object.fromEntries(Object.entries(counted).map(([size, pieces]) => [size, pieces + (held.get(`${line.productId}:${size}`) ?? 0)]))
      : null;
    const left = stock?.[line.size] ?? null;
    if (left !== null && left <= 0) {
      gone(`Size ${line.size} is sold out.`);
      continue;
    }
    const customisation = readCustomisation(product.customisation);
    let design: DesignView | null = null;
    if (line.design) {
      const saved = designs.get(line.design);
      design = saved ? toDesignView(saved, customisation) : null;
      if (!design) {
        gone("It can't be printed with your design any more.");
        continue;
      }
    } else if (customisation?.required) {
      gone("It's only sold printed with your own design now.");
      continue;
    }
    // Printing adds to the price, and to the MRP, so it's never counted as a discount
    const extra = design?.extra ?? 0;
    const item: CartItemView = {
      productId: line.productId,
      slug: product.slug,
      name: product.name,
      colour: product.colour ?? null,
      image: firstPhoto(product.images),
      size: line.size,
      sizes: product.sizes,
      soldOutSizes: stock ? product.sizes.filter((size) => stock[size] <= 0) : [],
      quantity: line.quantity,
      price: product.price + extra,
      mrp: Math.max(product.mrp ?? product.price, product.price) + extra,
      shippingFee: product.shippingFee ?? 0,
      returns: design && customisation?.noReturns ? PRINTED_NO_RETURNS : readReturns(product),
      design,
      stockLeft: left,
      stockProblem: null,
    };
    items.push(item);
    couponLines.push({
      productId: item.productId,
      category: product.category ?? null,
      price: item.price,
      mrp: item.mrp,
      quantity: item.quantity,
      shippingFee: item.shippingFee,
    });
  }

  // A size with fewer left than the cart has of it, plain and printed together, can't be ordered
  const wanted = new Map<string, number>();
  for (const item of items) wanted.set(`${item.productId}:${item.size}`, (wanted.get(`${item.productId}:${item.size}`) ?? 0) + item.quantity);
  for (const item of items) {
    const inCart = wanted.get(`${item.productId}:${item.size}`) ?? 0;
    if (item.stockLeft === null || inCart <= item.stockLeft) continue;
    const pieces = item.stockLeft === 1 ? "Only 1 is left" : `Only ${item.stockLeft} are left`;
    item.stockProblem =
      inCart === item.quantity
        ? `${pieces} in size ${item.size}. Lower the quantity to order it.`
        : `${pieces} in size ${item.size}, and your cart has ${inCart} in all. Lower the quantity to order.`;
  }

  const sum = (amount: (item: CartItemView) => number) => items.reduce((total, item) => total + amount(item), 0);
  const subtotal = sum((item) => item.price * item.quantity);
  const totalMrp = sum((item) => item.mrp * item.quantity);
  const fees = shippingFor(items);
  // Shipping is free on a customer's first order (the home page's offer). Guests see the fees until
  // they sign in.
  const waived = user && fees > 0 && (await isFirstOrder(String(user._id))) ? fees : 0;
  return {
    items,
    unavailable,
    couponLines,
    count: sum((item) => item.quantity),
    totalMrp,
    discount: totalMrp - subtotal,
    subtotal,
    delivery: fees - waived,
    shippingWaived: waived,
  };
}

type PricedItems = Awaited<ReturnType<typeof priceItems>>;

// The whole cart: its items and totals, with the coupon worked out. Only signed-in customers have
// a coupon: it's kept with their account's cart.
async function withCoupon(user: User, priced: PricedItems, couponCode: string | null): Promise<Cart> {
  const { couponLines, ...totals } = priced;
  const coupon =
    user && couponCode && priced.items.length > 0 ? await couponForCart(couponCode, String(user._id), couponLines, priced.delivery) : null;
  return { signedIn: Boolean(user), ...totals, coupon, total: priced.subtotal + priced.delivery - (coupon?.discount ?? 0) };
}

// The visitor's cart items, read once per request, so the header and the cart page share one
// lookup. Visitors with no cart cost no database lookup.
const loadItems = cache(async () => {
  const user = await getCurrentUser();
  const { lines, coupon } = user ? await accountCart(user._id) : { lines: await guestLines(), coupon: null };
  // Holds run out without anything running on a timer, so a cart with items gives back any that have
  // first. After the cookies are read: a page being prebuilt can't read the time.
  if (lines.length > 0) await releaseExpiredHolds();
  return { user, coupon, priced: await priceItems(user, lines) };
});

// How many pieces the visitor's cart holds, for the header. Works out no coupon.
export async function getCartCount() {
  return (await loadItems()).priced.count;
}

// The visitor's cart, with names, photos and prices from the shop, and the coupon worked out
export const getCart = cache(async (): Promise<Cart> => {
  const { user, coupon, priced } = await loadItems();
  return withCoupon(user, priced, coupon);
});

// An account's cart as its customer would see it, for the admin panel's Insights
export async function getAccountCart(userId: Types.ObjectId): Promise<Cart> {
  const owner = { _id: userId };
  const { lines, coupon } = await accountCart(userId);
  return withCoupon(owner, await priceItems(owner, lines), coupon);
}

// The coupons the cart offers the visitor, with what each would take off their cart
export async function getCouponOffers(): Promise<CouponOffer[]> {
  const { user, priced } = await loadItems();
  return couponOffers(user ? String(user._id) : null, priced.couponLines, priced.delivery);
}

export type CouponChange =
  | { result: "done"; cart: Cart }
  | { result: "problem"; status: number; reason: string; error: string; retryAfterSeconds?: number };

// Applies a coupon to the signed-in customer's cart, if it can be used on it now. A code that can't
// be used isn't kept, and the answer says why.
export async function applyCoupon(code: string): Promise<CouponChange> {
  const user = await getCurrentUser();
  if (!user) return { result: "problem", status: 401, reason: "signed-out", error: "Sign in to use a coupon." };
  // Codes that don't go on the cart count against the account, so codes can't be guessed. A code
  // that goes on, or an empty cart, is given back.
  const tries = await takeRateLimits([
    [LIMITS.couponTriesPerAccount, String(user._id)],
    [LIMITS.couponTriesPerAccountDaily, String(user._id)],
  ]);
  if (!tries.allowed) {
    const error = `Too many coupon codes were tried. Try again in ${waitText(tries.retryAfterSeconds)}.`;
    return { result: "problem", status: 429, reason: "too-many-tries", error, retryAfterSeconds: tries.retryAfterSeconds };
  }
  const emptyCart = async (): Promise<CouponChange> => {
    await tries.giveBack();
    return { result: "problem", status: 409, reason: "empty-cart", error: "Add something to your cart to use a coupon." };
  };
  const { lines } = await accountCart(user._id);
  const cart = await withCoupon(user, await priceItems(user, lines), code);
  if (cart.items.length === 0) return emptyCart();
  if (!cart.coupon || cart.coupon.problem) {
    return { result: "problem", status: 409, reason: "coupon-unusable", error: cart.coupon?.problem ?? "This coupon can't be used." };
  }
  const saved = await CartModel.updateOne({ user: user._id }, { $set: { coupon: cart.coupon.code } });
  if (saved.matchedCount === 0) return emptyCart();
  await tries.giveBack();
  return { result: "done", cart };
}

// Takes the coupon off the signed-in customer's cart
export async function removeCoupon(): Promise<CouponChange> {
  const user = await getCurrentUser();
  if (!user) return { result: "problem", status: 401, reason: "signed-out", error: "You've been signed out. Sign in again to continue." };
  await requireDatabase();
  await CartModel.updateOne({ user: user._id }, { $unset: { coupon: "" } });
  const { lines } = await accountCart(user._id);
  return { result: "done", cart: await withCoupon(user, await priceItems(user, lines), null) };
}

async function findProducts(ids: string[]) {
  await requireDatabase();
  return ProductModel.find(
    { _id: { $in: ids } },
    {
      slug: 1,
      name: 1,
      colour: 1,
      images: 1,
      price: 1,
      mrp: 1,
      shippingFee: 1,
      sizes: 1,
      visible: 1,
      category: 1,
      returnPolicy: 1,
      returnDays: 1,
      returnNote: 1,
      customisation: 1,
      trackStock: 1,
      stock: 1,
    },
  ).lean();
}

// Pieces left of each of a product's sizes, read now; null when its stock isn't counted or it's gone
export async function currentStock(productId: string) {
  await requireDatabase();
  const product = await ProductModel.findById(productId, { sizes: 1, trackStock: 1, stock: 1 }).lean();
  return product ? readStock(product, product.sizes) : null;
}

// The product, with how it can be customised now, if it can be bought in this size; null when it's
// gone, hidden or doesn't come in that size
export async function findBuyableProduct(productId: string, size: string) {
  await requireDatabase();
  const product = await ProductModel.findOne({ _id: productId, visible: true }, { sizes: 1, customisation: 1, trackStock: 1, stock: 1 }).lean();
  if (!product?.sizes.includes(size)) return null;
  return {
    sizes: product.sizes,
    customisation: readCustomisation(product.customisation),
    // Pieces left of this size; null when its stock isn't counted
    left: readStock(product, product.sizes)?.[size] ?? null,
  };
}

type CartChange = (lines: CartLine[]) => CartLine[] | CartProblem;

// Saves a change to an account's cart. Two changes at the same moment can't undo each other:
// the one that loses is worked out again on top of the other.
async function changeAccountCart(userId: Types.ObjectId, change: CartChange): Promise<CartProblem | null> {
  await requireDatabase();
  for (let attempt = 0; attempt < 3; attempt++) {
    const cart = (await CartModel.findOne({ user: userId })) ?? new CartModel({ user: userId, items: [] });
    const next = change(cart.items.map(lineFrom));
    if (isCartProblem(next)) return next;
    cart.set(
      "items",
      next.map((line) => ({ product: line.productId, size: line.size, quantity: line.quantity, design: line.design })),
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

// The designs already in a customer's cart for this product and size, so adding the same design again
// adds to that item rather than making another
export async function designsInCart(userId: Types.ObjectId, productId: string, size: string) {
  const { lines } = await accountCart(userId);
  return lines.flatMap((line) => (line.productId === productId && line.size === size && line.design ? [line.design] : []));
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

// Called once an order is placed: what it bought leaves the customer's cart, and so does the coupon
// it used, unless another has been applied since. Anything added since stays. A customer with no
// cart, such as one whose account has since been deleted, is left alone.
export async function removeFromAccountCart(userId: Types.ObjectId, bought: CartItemId[], couponUsed: string | null) {
  await requireDatabase();
  if (!(await CartModel.exists({ user: userId }))) return;
  const keys = new Set(bought.map(cartItemKey));
  await changeAccountCart(userId, (lines) => lines.filter((line) => !keys.has(cartItemKey(line))));
  if (couponUsed) await CartModel.updateOne({ user: userId, coupon: couponUsed }, { $unset: { coupon: "" } });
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
