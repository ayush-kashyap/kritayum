import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { ShoppingBag } from "lucide-react";
import { primaryButtonClass } from "@/app/components/forms/styles";
import ShippingFee from "@/app/components/shipping-fee";
import { getCart, getCouponOffers, type Cart } from "@/app/lib/cart";
import { cartItemKey, formatRupees } from "@/app/lib/cart-rules";
import type { CouponOffer } from "@/app/lib/coupon-rules";
import { isDatabaseUnavailable } from "@/app/lib/db";
import { loginPathFor } from "@/app/lib/return-path";
import { Loading, Skeleton } from "../account/account-ui";
import RetryButton from "../account/retry-button";
import { CartChangesProvider, CartItem, UnavailableCartItem } from "./cart-item";
import CouponBox from "./coupon-box";

export const metadata: Metadata = {
  title: "Cart | Kritayum",
  robots: { index: false },
};

// The heading shows at once; the cart loads in behind it
export const instant = true;

const CART_PATH = "/cart";

// Items on the left and the price summary on the right on wide screens; one column on phones
const layoutClass = "mt-6 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start";

function PriceRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-foreground">{value}</dd>
    </div>
  );
}

function PriceSummary({ cart, offers }: { cart: Cart; offers: CouponOffer[] }) {
  const couponDiscount = cart.coupon?.discount ?? 0;
  const saved = cart.discount + couponDiscount;
  return (
    // Stays in view beside the items; on a short screen it scrolls by itself, so "Place order" is never out of reach
    <section
      aria-labelledby="price-heading"
      className="rounded-2xl border bg-card p-5 sm:p-6 lg:sticky lg:top-below-header lg:max-h-[calc(100dvh-var(--header-height,0px)-3rem)] lg:overflow-y-auto lg:overscroll-contain"
    >
      <CouponBox signedIn={cart.signedIn} coupon={cart.coupon} offers={offers} loginHref={loginPathFor(CART_PATH)} />
      <h2 id="price-heading" className="mt-5 text-lg font-bold text-brand">
        Price details{" "}
        <span className="font-normal text-muted-foreground">
          ({cart.count} {cart.count === 1 ? "item" : "items"})
        </span>
      </h2>
      <dl className="mt-4 space-y-3">
        <PriceRow label="Total MRP" value={formatRupees(cart.totalMrp)} />
        {cart.discount > 0 && <PriceRow label="Discount on MRP" value={`−${formatRupees(cart.discount)}`} />}
        <PriceRow label="Shipping fee" value={<ShippingFee charged={cart.delivery} waived={cart.shippingWaived} />} />
        {cart.coupon && couponDiscount > 0 && <PriceRow label={`Coupon (${cart.coupon.code})`} value={`−${formatRupees(couponDiscount)}`} />}
        <div className="flex justify-between gap-4 border-t pt-4 text-lg font-bold text-foreground">
          <dt>Total amount</dt>
          <dd>{formatRupees(cart.total)}</dd>
        </div>
      </dl>
      <p className="mt-1 text-right text-xs text-muted-foreground">Inclusive of all taxes</p>

      {(cart.delivery > 0 || cart.shippingWaived > 0 || saved > 0) && (
        <div className="mt-4 space-y-1 rounded-xl bg-primary/10 px-4 py-3 text-sm text-foreground">
          {cart.shippingWaived > 0 && <p>Shipping is free on your first order.</p>}
          {cart.delivery > 0 && <p>Each product&apos;s shipping fee is counted once, however many you buy.</p>}
          {saved > 0 && <p>You save {formatRupees(saved)} on this order.</p>}
        </div>
      )}

      {cart.signedIn ? (
        // Next: the delivery address and how to pay
        <Link href="/checkout" className={`${primaryButtonClass} mt-5 w-full`}>
          Place order
        </Link>
      ) : (
        <Link href={loginPathFor(CART_PATH)} className={`${primaryButtonClass} mt-5 w-full`}>
          Sign in to place order
        </Link>
      )}
    </section>
  );
}

function EmptyCart({ signedIn }: { signedIn: boolean }) {
  return (
    <div className="mt-6 flex flex-col items-center rounded-2xl border bg-card px-6 py-14 text-center">
      <span className="flex size-20 items-center justify-center rounded-full bg-primary/10 text-brand">
        <ShoppingBag className="size-9" aria-hidden="true" />
      </span>
      <h2 className="mt-5 text-2xl font-bold text-brand">Your cart is empty</h2>
      <p className="mt-2 max-w-sm text-muted-foreground">
        Find something you love, and it&apos;ll wait here until you&apos;re ready.
      </p>
      <Link href="/" className={`${primaryButtonClass} mt-6`}>
        Continue shopping
      </Link>
      {/* A signed-in customer's cart is kept with their account */}
      {!signedIn && (
        <p className="mt-5 text-sm text-muted-foreground">
          Added things on another device?{" "}
          <Link href={loginPathFor(CART_PATH)} className="font-bold text-brand underline underline-offset-4">
            Sign in
          </Link>{" "}
          to see them.
        </p>
      )}
    </div>
  );
}

function CartUnavailable() {
  return (
    <div
      role="alert"
      className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-destructive/40 bg-destructive/5 p-5"
    >
      <p className="text-destructive">We can&apos;t load your cart right now. Please try again in a moment.</p>
      <RetryButton />
    </div>
  );
}

async function CartContents() {
  let cart: Cart;
  let offers: CouponOffer[];
  try {
    cart = await getCart();
    // Only a cart with something to buy offers coupons, so an empty one costs no lookup
    offers = cart.items.length > 0 ? await getCouponOffers() : [];
  } catch (error) {
    if (isDatabaseUnavailable(error)) return <CartUnavailable />;
    throw error;
  }
  if (cart.items.length === 0 && cart.unavailable.length === 0) return <EmptyCart signedIn={cart.signedIn} />;

  return (
    <div className={layoutClass}>
      <div>
        {cart.items.length > 0 ? (
          <CartChangesProvider>
            <ul aria-label="Items in your cart" className="space-y-4">
              {cart.items.map((item) => (
                <li key={cartItemKey(item)}>
                  <CartItem
                    item={item}
                    alsoInCart={cart.items
                      .filter(
                        (other) =>
                          other.productId === item.productId && other.size !== item.size && other.design?.id === item.design?.id,
                      )
                      .map((other) => ({ size: other.size, quantity: other.quantity }))}
                  />
                </li>
              ))}
            </ul>
          </CartChangesProvider>
        ) : (
          <div className="rounded-2xl border bg-card p-5">
            <p className="text-foreground">Nothing in your cart can be bought right now.</p>
            <Link href="/" className="mt-2 inline-block font-bold text-brand underline underline-offset-4">
              Continue shopping
            </Link>
          </div>
        )}

        {cart.unavailable.length > 0 && (
          <section aria-labelledby="unavailable-heading" className="mt-8">
            <h2 id="unavailable-heading" className="text-lg font-bold text-brand">
              No longer available
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              These can&apos;t be bought any more, so they&apos;re not in your total.
            </p>
            <ul className="mt-3 space-y-3">
              {cart.unavailable.map((item) => (
                <li key={cartItemKey(item)}>
                  <UnavailableCartItem item={item} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {cart.items.length > 0 && <PriceSummary cart={cart} offers={offers} />}
    </div>
  );
}

function CartSkeleton() {
  return (
    <Loading label="Loading your cart…" className={layoutClass}>
      <div className="space-y-4">
        {[0, 1].map((card) => (
          <div key={card} className="flex gap-4 rounded-2xl border bg-card p-4 sm:gap-5 sm:p-5">
            <Skeleton className="aspect-3/4 w-24 shrink-0 rounded-xl sm:w-28" />
            <div className="min-w-0 flex-1">
              <Skeleton className="h-5 w-48 max-w-full" />
              <Skeleton className="mt-2 h-4 w-24" />
              <div className="mt-4 flex gap-4">
                <Skeleton className="h-9 w-24" />
                <Skeleton className="h-9 w-20" />
              </div>
              <Skeleton className="mt-4 h-6 w-36" />
            </div>
          </div>
        ))}
      </div>
      <div className="rounded-2xl border bg-card p-5 sm:p-6">
        <Skeleton className="h-6 w-40" />
        {[0, 1, 2].map((row) => (
          <div key={row} className="mt-4 flex justify-between">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-4 w-16" />
          </div>
        ))}
        <Skeleton className="mt-6 h-12 w-full rounded-xl" />
      </div>
    </Loading>
  );
}

export default function CartPage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:py-10">
      {/* Takes the focus when an item is removed (see cart-item.tsx) */}
      <h1 id="cart-heading" tabIndex={-1} className="text-3xl font-bold text-brand outline-none sm:text-4xl">
        Your cart
      </h1>
      <Suspense fallback={<CartSkeleton />}>
        <CartContents />
      </Suspense>
    </main>
  );
}
