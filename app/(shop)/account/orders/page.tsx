import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChevronRight, Package } from "lucide-react";
import { primaryButtonClass } from "@/app/components/forms/styles";
import { formatRupees } from "@/app/lib/cart-rules";
import { isDatabaseUnavailable } from "@/app/lib/db";
import { formatOrderDate, PAYMENT_METHOD_NAMES, type OrderView } from "@/app/lib/order-rules";
import { checkAwaitingPayments, listOrders } from "@/app/lib/orders";
import { AccountUnavailable, Loading, PageHeading, Skeleton } from "../account-ui";
import { loadAccount } from "../load-account";
import { itemCount, OrderItemPhoto, OrderStatusBadge } from "./order-ui";

export const metadata: Metadata = {
  title: "Orders | Kritayum",
  robots: { index: false },
};

// The heading shows at once; the orders load in behind it
export const instant = true;

const TITLE = "Orders";
const DESCRIPTION = "The orders you've placed, newest first.";

// The photos of up to this many of an order's items
const PHOTOS = 4;

function OrderCard({ order }: { order: OrderView }) {
  return (
    <article className="relative rounded-2xl border bg-card p-5 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ring sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="text-lg font-bold text-brand">
            {/* Stretched over the card, so all of it opens the order */}
            <Link href={`/account/orders/${order.number}`} className="outline-none after:absolute after:inset-0 after:rounded-2xl hover:underline">
              Order {order.number}
            </Link>
          </h2>
          <OrderStatusBadge status={order.status} />
        </div>
        <p className="text-sm text-muted-foreground">Placed on {formatOrderDate(order.placedAt)}</p>
      </div>
      <div className="mt-4 flex items-center gap-4">
        <div className="flex gap-2">
          {order.items.slice(0, PHOTOS).map((item) => (
            <OrderItemPhoto key={`${item.productId}:${item.size}`} image={item.image} className="w-12" />
          ))}
          {order.items.length > PHOTOS && (
            <span className="flex aspect-3/4 w-12 items-center justify-center rounded-lg bg-primary/10 text-sm font-bold text-brand">
              +{order.items.length - PHOTOS}
            </span>
          )}
        </div>
        <p className="min-w-0 flex-1 text-sm text-foreground/80">
          {itemCount(order)} · <span className="font-bold text-foreground">{formatRupees(order.total)}</span>
          <span className="block text-muted-foreground">{PAYMENT_METHOD_NAMES[order.paymentMethod]}</span>
        </p>
        <ChevronRight className="size-5 shrink-0 text-brand" aria-hidden="true" />
      </div>
    </article>
  );
}

async function OrderList() {
  const account = await loadAccount("/account/orders");
  let orders: OrderView[] | null = null;
  if (account) {
    try {
      // A payment made after its page closed shows here as an order
      await checkAwaitingPayments(account.id);
      orders = await listOrders(account.id);
    } catch (error) {
      if (!isDatabaseUnavailable(error)) throw error;
    }
  }
  if (!orders) {
    return (
      <div className="mt-8">
        <AccountUnavailable />
      </div>
    );
  }

  if (orders.length === 0) {
    return (
      <div className="mt-8 flex flex-col items-center rounded-2xl border bg-card px-6 py-14 text-center">
        <span className="flex size-16 items-center justify-center rounded-full bg-primary/10 text-brand">
          <Package className="size-8" aria-hidden="true" />
        </span>
        <h2 className="mt-5 text-xl font-bold text-brand">No orders yet</h2>
        <p className="mt-2 max-w-sm text-muted-foreground">Orders you place will show here.</p>
        <Link href="/" className={`${primaryButtonClass} mt-6`}>
          Start shopping
        </Link>
      </div>
    );
  }

  return (
    <ul aria-label="Your orders" className="mt-8 space-y-4">
      {orders.map((order) => (
        <li key={order.number}>
          <OrderCard order={order} />
        </li>
      ))}
    </ul>
  );
}

function OrdersSkeleton() {
  return (
    <Loading label="Loading your orders…" className="mt-8 space-y-4">
      {[0, 1].map((card) => (
        <div key={card} className="rounded-2xl border bg-card p-5 sm:p-6">
          <Skeleton className="h-6 w-48" />
          <div className="mt-4 flex items-center gap-4">
            <Skeleton className="aspect-3/4 w-12 rounded-lg" />
            <Skeleton className="aspect-3/4 w-12 rounded-lg" />
            <div className="flex-1">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="mt-2 h-4 w-24" />
            </div>
          </div>
        </div>
      ))}
    </Loading>
  );
}

export default function OrdersPage() {
  return (
    <>
      <PageHeading title={TITLE} description={DESCRIPTION} />
      <Suspense fallback={<OrdersSkeleton />}>
        <OrderList />
      </Suspense>
    </>
  );
}
