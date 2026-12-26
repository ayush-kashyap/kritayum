import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { Printer } from "lucide-react";
import DesignSummary from "@/app/components/design-summary";
import { secondaryButtonClass } from "@/app/components/forms/styles";
import { formatPhone, Loading, PageHeading, Skeleton } from "@/app/(shop)/account/account-ui";
import { OrderSteps } from "@/app/(shop)/account/orders/[number]/order-status";
import { itemCount, OrderItemPhoto, OrderStatusBadge } from "@/app/(shop)/account/orders/order-ui";
import ShipmentDetails from "@/app/(shop)/account/orders/shipment-details";
import { loadAdmin } from "@/app/lib/admin";
import { findAdminOrder, type AdminOrderView } from "@/app/lib/admin-orders";
import { cartItemKey, formatRupees } from "@/app/lib/cart-rules";
import { isDatabaseUnavailable } from "@/app/lib/db";
import { isOrderNumber, isOrderStep, PAYMENT_METHOD_NAMES, REQUEST_KIND_NAMES, REQUEST_REASONS } from "@/app/lib/order-rules";
import { productPath } from "@/app/lib/product-view";
import { AdminUnavailable, BackLink, formatDateTime } from "../../admin-ui";
import { MarkRefunded, ShipmentEditor, ShopCancel, StatusControl } from "./order-actions";

export const metadata: Metadata = { title: "Order" };

// The back link shows at once; the order loads in behind it
export const instant = true;

const cardClass = "rounded-2xl border bg-card p-5 sm:p-6";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right wrap-break-word">{children}</dd>
    </div>
  );
}

function Items({ order }: { order: AdminOrderView }) {
  return (
    <section aria-labelledby="items-heading" className={cardClass}>
      <h2 id="items-heading" className="text-xl font-bold text-brand">
        {itemCount(order)}
      </h2>
      <ul className="mt-4 divide-y">
        {order.items.map((item) => (
          <li key={cartItemKey({ productId: item.productId, size: item.size, design: item.design })} className="flex gap-4 py-4 first:pt-0 last:pb-0">
            <OrderItemPhoto image={item.image} className="w-16" />
            <div className="min-w-0 flex-1">
              <Link href={productPath(item.slug)} className="font-bold hover:underline">
                {item.name}
              </Link>
              <p className="mt-0.5 text-sm text-muted-foreground">
                {[item.colour, `Size ${item.size}`, `Qty ${item.quantity}`].filter(Boolean).join(" · ")}
              </p>
              <p className="mt-1 text-sm">
                <span className="font-bold">{formatRupees(item.price * item.quantity)}</span>
                <span className="text-muted-foreground"> ({formatRupees(item.price)} each)</span>
                {item.shippingFee > 0 && <span className="text-muted-foreground"> · {formatRupees(item.shippingFee)} shipping</span>}
              </p>
              {item.design && <DesignSummary design={item.design} forShop />}
              {item.request && (
                <div className="mt-3 rounded-xl bg-primary/10 px-4 py-3 text-sm">
                  <p className="font-bold text-brand">
                    {REQUEST_KIND_NAMES[item.request.kind]} requested · {formatDateTime(item.request.requestedAt)}
                  </p>
                  <p className="mt-0.5">
                    {[
                      `${item.request.quantity} ${item.request.quantity === 1 ? "piece" : "pieces"}`,
                      item.request.newSize ? `New size ${item.request.newSize}` : null,
                      REQUEST_REASONS[item.request.reason],
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {item.request.details && <p className="mt-1 whitespace-pre-line text-foreground/80">“{item.request.details}”</p>}
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Status({ order }: { order: AdminOrderView }) {
  const step = isOrderStep(order.status) ? order.status : null;
  return (
    <section aria-labelledby="status-heading" className={cardClass}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <h2 id="status-heading" className="text-xl font-bold text-brand">
          Status
        </h2>
        {step && step !== "delivered" && (
          <ShopCancel number={order.number} status={step} paymentMethod={order.paymentMethod} total={order.total} />
        )}
      </div>
      <OrderSteps order={order} />
      {step ? (
        <ShipmentEditor key={`shipment-${step}`} number={order.number} status={step} shipment={order.shipment} />
      ) : (
        order.shipment && <ShipmentDetails shipment={order.shipment} className="mt-5" />
      )}
      {step && <StatusControl key={step} number={order.number} status={step} shipment={order.shipment} />}
    </section>
  );
}

function Details({ order }: { order: AdminOrderView }) {
  const { address, customer, payment, refund, cancellation } = order;
  return (
    <div className="space-y-6">
      <section aria-labelledby="customer-heading" className={cardClass}>
        <h2 id="customer-heading" className="text-lg font-bold text-brand">
          Customer
        </h2>
        {customer.email ? (
          <>
            {customer.name && <p className="mt-3 font-bold wrap-break-word">{customer.name}</p>}
            <a href={`mailto:${customer.email}`} className="mt-1 block font-bold break-all text-brand underline underline-offset-4">
              {customer.email}
            </a>
          </>
        ) : (
          <p className="mt-3 text-muted-foreground">The account was deleted.</p>
        )}
      </section>

      <section aria-labelledby="address-heading" className={cardClass}>
        <h2 id="address-heading" className="text-lg font-bold text-brand">
          Delivery address
        </h2>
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
        <p className="mt-2 text-sm">
          <a href={`tel:${address.phone}`} className="font-bold text-brand underline underline-offset-4">
            {formatPhone(address.phone)}
          </a>
        </p>
        {order.addressChangedAt && (
          <p className="mt-3 border-t pt-3 text-sm text-muted-foreground">Changed by the customer on {formatDateTime(order.addressChangedAt)}.</p>
        )}
      </section>

      <section aria-labelledby="payment-heading" className={cardClass}>
        <h2 id="payment-heading" className="text-lg font-bold text-brand">
          Payment
        </h2>
        <p className="mt-3 font-bold">{PAYMENT_METHOD_NAMES[order.paymentMethod]}</p>
        <dl className="mt-4 space-y-3 border-t pt-4 text-sm">
          <Row label="Total MRP">{formatRupees(order.totalMrp)}</Row>
          {order.discount > 0 && <Row label="Discount">−{formatRupees(order.discount)}</Row>}
          <Row label="Shipping">{order.delivery === 0 ? "Free" : formatRupees(order.delivery)}</Row>
          {order.shippingWaived > 0 && <Row label="Waived (first order)">{formatRupees(order.shippingWaived)}</Row>}
          {order.coupon && (
            <Row label={`Coupon ${order.coupon.code}`}>
              −{formatRupees(order.coupon.discount)}
              <span className="block text-muted-foreground">{order.coupon.summary}</span>
            </Row>
          )}
          <div className="flex justify-between gap-4 border-t pt-3 text-base font-bold">
            <dt>Total</dt>
            <dd>{formatRupees(order.total)}</dd>
          </div>
          {cancellation && cancellation.charge > 0 && <Row label="Cancellation charge">{formatRupees(cancellation.charge)}</Row>}
          {refund && (
            <Row label={refund.status === "refunded" ? "Refunded" : "Refund due"}>
              <span className={`font-bold ${refund.status === "due" ? "text-destructive" : ""}`}>{formatRupees(refund.amount)}</span>
              {refund.refundedAt && <span className="block text-muted-foreground">{formatDateTime(refund.refundedAt)}</span>}
            </Row>
          )}
          {payment.paidAt && <Row label="Paid">{formatDateTime(payment.paidAt)}</Row>}
          {payment.razorpayOrderId && (
            <Row label="Razorpay order">
              <span className="font-mono text-xs break-all">{payment.razorpayOrderId}</span>
            </Row>
          )}
          {payment.razorpayPaymentId && (
            <Row label="Razorpay payment">
              <span className="font-mono text-xs break-all">{payment.razorpayPaymentId}</span>
            </Row>
          )}
          <Row label="Confirmation email">{order.confirmationEmailedAt ? formatDateTime(order.confirmationEmailedAt) : "Not sent"}</Row>
        </dl>
        {refund?.status === "due" && <MarkRefunded number={order.number} amount={refund.amount} />}
      </section>
    </div>
  );
}

async function readOrder(number: string) {
  try {
    return { order: await findAdminOrder(number) };
  } catch (error) {
    if (isDatabaseUnavailable(error)) return null;
    throw error;
  }
}

async function OrderDetails({ params }: Pick<PageProps<"/v1/admin/orders/[number]">, "params">) {
  const { number } = await params;
  const admin = await loadAdmin("orders", `/v1/admin/orders/${number}`);
  if (admin && !isOrderNumber(number)) notFound();
  const found = admin && (await readOrder(number));
  if (!found) return <AdminUnavailable />;
  const { order } = found;
  if (!order) notFound();

  return (
    <>
      <PageHeading
        title={`Order ${order.number}`}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <OrderStatusBadge status={order.status} />
            <span>Ordered {formatDateTime(order.placedAt)}</span>
          </span>
        }
        action={
          order.status !== "cancelled" && (
            <Link href={`/v1/admin/orders/receipts?numbers=${order.number}`} className={secondaryButtonClass}>
              <Printer className="size-4" aria-hidden="true" />
              Print receipt
            </Link>
          )
        }
      />
      <div className="mt-8 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start">
        <div className="space-y-6">
          <Items order={order} />
          <Status order={order} />
        </div>
        <Details order={order} />
      </div>
    </>
  );
}

function OrderSkeleton() {
  return (
    <Loading label="Loading the order…">
      <Skeleton className="h-10 w-72 max-w-full" />
      <div className="mt-8 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <Skeleton className="h-80 rounded-2xl" />
        <Skeleton className="h-80 rounded-2xl" />
      </div>
    </Loading>
  );
}

export default function AdminOrderPage({ params }: PageProps<"/v1/admin/orders/[number]">) {
  return (
    <>
      <BackLink href="/v1/admin/orders">All orders</BackLink>
      <Suspense fallback={<OrderSkeleton />}>
        <OrderDetails params={params} />
      </Suspense>
    </>
  );
}
