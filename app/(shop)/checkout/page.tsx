import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChevronLeft, PackageX, ShoppingBag } from "lucide-react";
import { primaryButtonClass } from "@/app/components/forms/styles";
import { getCart, type Cart } from "@/app/lib/cart";
import { isDatabaseUnavailable } from "@/app/lib/db";
import { locationSearchEnabled } from "@/app/lib/places";
import { onlinePaymentsEnabled } from "@/app/lib/razorpay";
import { Loading, Skeleton } from "../account/account-ui";
import { loadAccount } from "../account/load-account";
import RetryButton from "../account/retry-button";
import CheckoutForm from "./checkout-form";
import { checkoutLayoutClass } from "./checkout-layout";

export const metadata: Metadata = {
  title: "Checkout | Kritayum",
  robots: { index: false },
};

// The heading shows at once; the cart and addresses load in behind it
export const instant = true;

// The step after the cart: where the order goes, how it's paid for, and placing it. Signed-out
// visitors are sent to sign in first (by the proxy, and by loadAccount if their session has ended),
// then come back here.
const CHECKOUT_PATH = "/checkout";

function CheckoutUnavailable() {
  return (
    <div
      role="alert"
      className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-destructive/40 bg-destructive/5 p-5"
    >
      <p className="text-destructive">We can&apos;t load your checkout right now. Please try again in a moment.</p>
      <RetryButton />
    </div>
  );
}

function NothingToBuy() {
  return (
    <div className="mt-6 flex flex-col items-center rounded-2xl border bg-card px-6 py-14 text-center">
      <span className="flex size-20 items-center justify-center rounded-full bg-primary/10 text-brand">
        <ShoppingBag className="size-9" aria-hidden="true" />
      </span>
      <h2 className="mt-5 text-2xl font-bold text-brand">There&apos;s nothing to order</h2>
      <p className="mt-2 max-w-sm text-muted-foreground">Your cart has nothing that can be bought right now.</p>
      <Link href="/" className={`${primaryButtonClass} mt-6`}>
        Continue shopping
      </Link>
    </div>
  );
}

// Fewer of something are left than the cart has: the cart is where to change it
function TooFewLeft({ items }: { items: Cart["items"] }) {
  return (
    <div className="mt-6 flex flex-col items-center rounded-2xl border bg-card px-6 py-14 text-center">
      <span className="flex size-20 items-center justify-center rounded-full bg-primary/10 text-brand">
        <PackageX className="size-9" aria-hidden="true" />
      </span>
      <h2 className="mt-5 text-2xl font-bold text-brand">Some sizes are running out</h2>
      <ul className="mt-3 max-w-md space-y-1 text-muted-foreground">
        {items.map((item) => (
          <li key={`${item.productId}:${item.size}`}>
            <span className="font-bold text-foreground">{item.name}</span>: {item.stockProblem}
          </li>
        ))}
      </ul>
      <Link href="/cart" className={`${primaryButtonClass} mt-6`}>
        Change your cart
      </Link>
    </div>
  );
}

async function Checkout() {
  const account = await loadAccount(CHECKOUT_PATH);
  if (!account) return <CheckoutUnavailable />;
  let cart: Cart;
  try {
    cart = await getCart();
  } catch (error) {
    if (isDatabaseUnavailable(error)) return <CheckoutUnavailable />;
    throw error;
  }
  if (cart.items.length === 0) return <NothingToBuy />;
  // One message for each size, however many of the cart's items are of it
  const tooMany = cart.items.filter(
    (item, index) => item.stockProblem && cart.items.findIndex((other) => other.productId === item.productId && other.size === item.size) === index,
  );
  if (tooMany.length > 0) return <TooFewLeft items={tooMany} />;

  return (
    <CheckoutForm
      cart={cart}
      account={account}
      onlinePayments={onlinePaymentsEnabled()}
      locationSearch={locationSearchEnabled()}
    />
  );
}

function CheckoutSkeleton() {
  return (
    <Loading label="Loading your checkout…" className={checkoutLayoutClass}>
      <div className="space-y-6">
        {[3, 2].map((rows, card) => (
          <div key={card} className="rounded-2xl border bg-card p-5 sm:p-6">
            <Skeleton className="h-6 w-44" />
            {Array.from({ length: rows }, (_, row) => (
              <Skeleton key={row} className="mt-4 h-20 w-full rounded-xl" />
            ))}
          </div>
        ))}
      </div>
      <div className="rounded-2xl border bg-card p-5 sm:p-6">
        <Skeleton className="h-6 w-40" />
        {[0, 1].map((row) => (
          <div key={row} className="mt-4 flex gap-3">
            <Skeleton className="aspect-3/4 w-14 shrink-0 rounded-lg" />
            <div className="flex-1">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="mt-2 h-4 w-1/3" />
            </div>
          </div>
        ))}
        <Skeleton className="mt-6 h-12 w-full rounded-xl" />
      </div>
    </Loading>
  );
}

export default function CheckoutPage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:py-10">
      <Link href="/cart" className="-ml-1 inline-flex items-center gap-1 py-1 text-sm font-bold text-brand hover:underline">
        <ChevronLeft className="size-4" aria-hidden="true" />
        Back to cart
      </Link>
      <h1 className="mt-2 text-3xl font-bold text-brand sm:text-4xl">Checkout</h1>
      <Suspense fallback={<CheckoutSkeleton />}>
        <Checkout />
      </Suspense>
    </main>
  );
}
