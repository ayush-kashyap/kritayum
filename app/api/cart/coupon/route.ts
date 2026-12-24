import { applyCoupon, removeCoupon, withCart, type CouponChange } from "@/app/lib/cart";
import { isCouponCode, normalizeCode } from "@/app/lib/coupon-rules";
import { NO_SUCH_COUPON } from "@/app/lib/coupons";
import { readJsonBody, tooManyRequests } from "@/app/lib/http";

// The coupon on the signed-in customer's cart. Guests sign in first: coupons are kept with the
// account's cart, and many depend on the customer's orders.

function answer(change: CouponChange) {
  if (change.result === "problem") {
    const { error, reason, status, retryAfterSeconds } = change;
    if (retryAfterSeconds) return tooManyRequests(retryAfterSeconds, error, reason);
    return Response.json({ error, reason }, { status });
  }
  const { coupon, total } = change.cart;
  return Response.json({ coupon, total });
}

// Applies a coupon: { code }, in any case. Answers 200 { coupon, total } once it's on the cart, or
// 409 with why it can't be used now (the code isn't kept then).
export async function POST(request: Request) {
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  const code = typeof body.code === "string" ? normalizeCode(body.code) : "";
  if (!code) return Response.json({ error: "Enter a coupon code.", reason: "no-code" }, { status: 400 });
  if (!isCouponCode(code)) {
    return Response.json({ error: NO_SUCH_COUPON, reason: "coupon-unusable" }, { status: 409 });
  }
  return withCart(async () => answer(await applyCoupon(code)));
}

// Takes the coupon off the cart. Answers 200 { coupon: null, total }.
export async function DELETE() {
  return withCart(async () => answer(await removeCoupon()));
}
