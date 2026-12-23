import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { CircleCheck, ChevronLeft } from "lucide-react";
import DesignSummary from "@/app/components/design-summary";
import ShippingFee from "@/app/components/shipping-fee";
import { cartItemKey, formatRupees } from "@/app/lib/cart-rules";
import { isDatabaseUnavailable } from "@/app/lib/db";
import {
  canChangeAddress,
  cancellationFor,
  formatOrderDate,
  isOrderNumber,
  PAYMENT_METHOD_NAMES,
  type OrderView,
} from "@/app/lib/order-rules";
import { checkAwaitingPayments, findOrder } from "@/app/lib/orders";
import { productPath } from "@/app/lib/product-view";
import { getShopSettings } from "@/app/lib/shop-settings";
import { SUPPORT_EMAIL } from "@/app/lib/site";
import { AccountUnavailable, formatPhone, Loading, Skeleton } from "../../account-ui";
import { loadAccount, type Account } from "../../load-account";
import { itemCount, OrderItemPhoto, OrderStatusBadge } from "../order-ui";
import ChangeAddress, { type SameAreaAddress } from "./change-address";
import OrderStatus from "./order-status";
import ReturnRequest from "./return-request";

export const metadata: Metadata = {
  title: "Order | Kritayum",
  robots: { index: false },
};

// The link back shows at once; the order loads in behind it
export const instant = true;

type Props = PageProps<"/account/orders/[number]">;

function PriceRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-foreground">{value}</dd>
    </div>
  );
}

const cardClass = "rounded-2xl border bg-card p-5 sm:p-6";

// Shown when the customer arrives straight from checkout
function PlacedBanner({ order }: { order: OrderView }) {
  return (
    <div role="status" className="mt-6 flex gap-4 rounded-2xl border border-primary/40 bg-primary/10 p-5 sm:p-6">
      <CircleCheck className="size-7 shrink-0 text-brand" aria-hidden="true" />
      <div>
        <p className="text-lg font-bold text-brand">Thank you, your order is placed</p>
        <p className="mt-1 text-foreground/80">
          {order.paymentMethod === "cod"
            ? `Pay ${formatRupees(order.total)} when it arrives.`
            : `We've received your payment of ${formatRupees(order.total)}.`}
        </p>
      </div>
    </div>
  );
}

// The bottom line of the payment card: what was paid, or is to be paid
function totalLabel(order: OrderView) {
  if (order.paymentMethod === "online") return "Total paid";
  if (order.status === "cancelled") return "Order total";
  return order.status === "delivered" ? "Paid on delivery" : "To pay on delivery";
}

function Order({
  order,
  placed,
  shippedCharge,
  saved,
}: {
  order: OrderView;
  placed: boolean;
  // The shop's charge for cancelling after shipping
  shippedCharge: number;
  // The customer's saved addresses in the order's PIN code
  saved: SameAreaAddress[];
}) {
  const { address, cancellation, refund } = order;
  const delivered = order.status === "delivered";
  const addressChangeable = canChangeAddress(order.status);
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <h1 className="flex flex-wrap items-center gap-x-3 gap-y-2 text-3xl font-bold text-brand sm:text-4xl">
          Order {order.number}
          <OrderStatusBadge status={order.status} />
        </h1>
        <p className="text-muted-foreground">Placed on {formatOrderDate(order.placedAt)}</p>
      </div>
      {placed && order.status === "placed" && <PlacedBanner order={order} />}

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start">
        <div className="space-y-6">
          <section aria-labelledby="items-heading" className={cardClass}>
            <h2 id="items-heading" className="text-xl font-bold text-brand">
              {itemCount(order)}
            </h2>
            <ul className="mt-4 divide-y">
              {order.items.map((item) => (
                <li key={cartItemKey({ productId: item.productId, size: item.size, design: item.design })} className="flex gap-4 py-4 first:pt-0 last:pb-0">
                  <OrderItemPhoto image={item.image} className="w-16" />
                  <div className="min-w-0 flex-1">
                    <Link href={productPath(item.slug)} className="font-bold text-foreground hover:underline">
                      {item.name}
                    </Link>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      {[item.colour, `Size ${item.size}`, `Qty ${item.quantity}`].filter(Boolean).join(" · ")}
                    </p>
                    <p className="mt-1 text-sm">
                      <span className="font-bold text-foreground">{formatRupees(item.price * item.quantity)}</span>
                      {item.mrp > item.price && (
                        <span className="ml-2 text-muted-foreground line-through">{formatRupees(item.mrp * item.quantity)}</span>
                      )}
                    </p>
                    {item.design && <DesignSummary design={item.design} />}
                    <ReturnRequest orderNumber={order.number} item={item} delivered={delivered} />
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <OrderStatus order={order} cancellable={cancellationFor(order, shippedCharge)} shippedCharge={shippedCharge} />
        </div>

        <div className="space-y-6">
          <section aria-labelledby="delivery-heading" className={cardClass}>
            <div className="flex items-baseline justify-between gap-4">
              <h2 id="delivery-heading" className="text-lg font-bold text-brand">
                Delivery address
              </h2>
              {addressChangeable && <ChangeAddress order={order} saved={saved} />}
            </div>
            <p className="mt-3 font-bold wrap-break-word">{address.fullName}</p>
            <address className="mt-1 leading-relaxed wrap-break-word text-foreground/80 not-italic">
              {address.line1}
              {address.line2 && (
                <>
                  <br />
                  {address.line2}
                </>
              )}
              <br />
              {address.city}, {address.state} {address.pincode}
              {address.landmark && (
                <>
                  <br />
                  Landmark: {address.landmark}
                </>
              )}
            </address>
            <p className="mt-2 text-sm text-muted-foreground">Phone: {formatPhone(address.phone)}</p>
            {(addressChangeable || order.addressChangedAt) && (
              <p className="mt-3 border-t pt-3 text-sm text-muted-foreground">
                {order.addressChangedAt && <>Changed on {formatOrderDate(order.addressChangedAt)}. </>}
                {addressChangeable && <>You can change it, within {address.pincode}, until the order is packed.</>}
              </p>
            )}
          </section>

          <section aria-labelledby="payment-heading" className={cardClass}>
            <h2 id="payment-heading" className="text-lg font-bold text-brand">
              Payment
            </h2>
            <p className="mt-3 font-bold">{PAYMENT_METHOD_NAMES[order.paymentMethod]}</p>
            <dl className="mt-4 space-y-3 border-t pt-4">
              <PriceRow label="Total MRP" value={formatRupees(order.totalMrp)} />
              {order.discount > 0 && <PriceRow label="Discount on MRP" value={`−${formatRupees(order.discount)}`} />}
              <PriceRow label="Shipping fee" value={<ShippingFee charged={order.delivery} waived={order.shippingWaived} />} />
              {order.coupon && <PriceRow label={`Coupon (${order.coupon.code})`} value={`−${formatRupees(order.coupon.discount)}`} />}
              <div className="flex justify-between gap-4 border-t pt-4 font-bold text-foreground">
                <dt>{totalLabel(order)}</dt>
                <dd>{formatRupees(order.total)}</dd>
              </div>
              {cancellation && cancellation.charge > 0 && (
                <PriceRow label="Cancellation charge" value={`−${formatRupees(cancellation.charge)}`} />
              )}
              {refund && (
                <div className="flex justify-between gap-4 font-bold text-foreground">
                  <dt>{refund.status === "refunded" ? "Refunded" : "Refund due"}</dt>
                  <dd>{formatRupees(refund.amount)}</dd>
                </div>
              )}
            </dl>
            {refund && (
              <p className="mt-3 text-sm text-muted-foreground">
                {refund.status === "refunded" && refund.refundedAt
                  ? `Sent back to how you paid on ${formatOrderDate(refund.refundedAt)}.`
                  : "We'll send it back the way you paid."}
              </p>
            )}
          </section>

          <p className="text-sm text-muted-foreground">
            Questions about this order? Write to{" "}
            <a
              href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Order ${order.number}`)}`}
              className="font-bold text-brand underline underline-offset-4"
            >
              {SUPPORT_EMAIL}
            </a>{" "}
            with your order number.
          </p>
        </div>
      </div>
    </>
  );
}

async function OrderDetails({ params, searchParams }: Props) {
  const { number } = await params;
  const account = await loadAccount(`/account/orders/${number}`);
  if (!account) return <AccountUnavailable title="Order" />;
  if (!isOrderNumber(number)) notFound();

  let order: OrderView | null;
  let shippedCharge: number;
  try {
    // An order paid after its page closed is placed now
    await checkAwaitingPayments(account.id, number);
    [order, { cancellationCharge: shippedCharge }] = await Promise.all([findOrder(account.id, number), getShopSettings()]);
  } catch (error) {
    if (isDatabaseUnavailable(error)) return <AccountUnavailable title="Order" />;
    throw error;
  }
  if (!order) notFound();

  // Checkout comes here with ?placed=1
  const placed = (await searchParams).placed === "1";
  return <Order order={order} placed={placed} shippedCharge={shippedCharge} saved={sameAreaAddresses(account, order)} />;
}

// The saved addresses the order's address can change to: those in its PIN code
function sameAreaAddresses(account: Account, order: OrderView): SameAreaAddress[] {
  return account.addresses
    .filter((address) => address.pincode === order.address.pincode)
    .map(({ id, fullName, phone, line1, line2, landmark }) => ({
      id,
      fullName,
      phone,
      line1,
      line2,
      landmark,
    }));
}

function OrderSkeleton() {
  return (
    <Loading label="Loading your order…">
      <Skeleton className="h-10 w-72 max-w-full" />
      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className={cardClass}>
          <Skeleton className="h-6 w-32" />
          {[0, 1].map((row) => (
            <div key={row} className="mt-4 flex gap-4">
              <Skeleton className="aspect-3/4 w-16 shrink-0 rounded-lg" />
              <div className="flex-1">
                <Skeleton className="h-5 w-3/4" />
                <Skeleton className="mt-2 h-4 w-1/3" />
              </div>
            </div>
          ))}
        </div>
        <div className={cardClass}>
          <Skeleton className="h-6 w-40" />
          <Skeleton className="mt-3 h-4 w-full" />
          <Skeleton className="mt-2 h-4 w-3/4" />
        </div>
      </div>
    </Loading>
  );
}

export default function OrderPage({ params, searchParams }: Props) {
  return (
    <>
      <Link href="/account/orders" className="-ml-1 mb-4 inline-flex items-center gap-1 py-1 text-sm font-bold text-brand hover:underline">
        <ChevronLeft className="size-4" aria-hidden="true" />
        All orders
      </Link>
      <Suspense fallback={<OrderSkeleton />}>
        <OrderDetails params={params} searchParams={searchParams} />
      </Suspense>
    </>
  );
}
