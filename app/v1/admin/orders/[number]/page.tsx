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
import { findAdminOrder, findUnpaidOrder, type AdminOrderView, type UnpaidOrderView } from "@/app/lib/admin-orders";
import { cartItemKey, formatRupees } from "@/app/lib/cart-rules";
import { isDatabaseUnavailable } from "@/app/lib/db";
import { isOrderNumber, isOrderStep, PAYMENT_METHOD_NAMES, REQUEST_REASONS, requestTitle } from "@/app/lib/order-rules";
import { productPath } from "@/app/lib/product-view";
import { AdminUnavailable, BackLink, formatDateTime } from "../../admin-ui";
import { CheckPayment, MarkRefunded, ParcelReceived, RequestActions, ShipmentEditor, ShopCancel, StatusControl } from "./order-actions";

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
                    {requestTitle(item.request.kind, item.request.status)} · {formatDateTime(item.request.updatedAt ?? item.request.requestedAt)}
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
                  {item.request.note && <p className="mt-1 whitespace-pre-line">Your note: {item.request.note}</p>}
                  {item.request.refund && (
                    <p className="mt-1 font-bold">
                      {item.request.refund.status === "refunded" ? "Refunded" : "Refund due"} {formatRupees(item.request.refund.amount)}
                    </p>
                  )}
                  <RequestActions
                    number={order.number}
                    item={{ productId: item.productId, size: item.size, design: item.design?.id ?? null }}
                    kind={item.request.kind}
                    status={item.request.status}
                    refundCap={Math.min(item.price * item.request.quantity, order.total)}
                    refundDue={item.request.refund?.status === "due" ? item.request.refund.amount : null}
                    online={order.paymentMethod === "online"}
                  />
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
      {order.awaitingParcelBack && <ParcelReceived number={order.number} />}
    </section>
  );
}

// What the team changed, newest first
function History({ order }: { order: AdminOrderView }) {
  if (order.history.length === 0) return null;
  return (
    <section aria-labelledby="history-heading" className={cardClass}>
      <h2 id="history-heading" className="text-lg font-bold text-brand">
        History
      </h2>
      <ol className="mt-3 space-y-3 text-sm">
        {order.history.map((entry, index) => (
          <li key={`${entry.at}-${index}`}>
            <p>{entry.action}</p>
            <p className="text-muted-foreground">
              {entry.name}, {formatDateTime(entry.at)}
            </p>
          </li>
        ))}
      </ol>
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
          <p className="mt-3 text-muted-foreground">Account deleted.</p>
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
          <p className="mt-3 border-t pt-3 text-sm text-muted-foreground">Changed by customer, {formatDateTime(order.addressChangedAt)}</p>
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
        {refund?.status === "due" && <MarkRefunded number={order.number} amount={refund.amount} online={order.paymentMethod === "online"} />}
      </section>
    </div>
  );
}

// An order still waiting for its online payment: what it is, and a check with Razorpay for a customer
// who says they paid
function UnpaidOrder({ order }: { order: UnpaidOrderView }) {
  return (
    <>
      <PageHeading title={`Order ${order.number}`} description={<span>Unpaid · started {formatDateTime(order.createdAt)}</span>} />
      <section aria-labelledby="unpaid-heading" className={`${cardClass} mt-8 max-w-2xl`}>
        <h2 id="unpaid-heading" className="text-xl font-bold text-brand">
          Waiting for payment
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {order.replaced
            ? "Replaced by a newer checkout. A payment for it is refunded."
            : order.holdUntil
              ? `Stock held until ${formatDateTime(order.holdUntil)}.`
              : "Stock released. A late payment is placed only if the stock is still there."}
        </p>
        <dl className="mt-4 space-y-3 border-t pt-4 text-sm">
          <Row label="Customer">{order.customer.email ?? "Account deleted"}</Row>
          <Row label="Items">
            {order.items.map((item) => (
              <span key={`${item.name}-${item.size}`} className="block">
                {item.name} · {item.size} · Qty {item.quantity}
              </span>
            ))}
          </Row>
          <Row label="Total">{formatRupees(order.total)}</Row>
          {order.razorpayOrderId && (
            <Row label="Razorpay order">
              <span className="font-mono text-xs break-all">{order.razorpayOrderId}</span>
            </Row>
          )}
        </dl>
        {order.razorpayOrderId && (
          <div className="mt-5 border-t pt-5">
            <CheckPayment number={order.number} />
          </div>
        )}
      </section>
    </>
  );
}

async function readOrder(number: string) {
  try {
    const order = await findAdminOrder(number);
    return { order, unpaid: order ? null : await findUnpaidOrder(number) };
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
  const { order, unpaid } = found;
  if (!order && unpaid) return <UnpaidOrder order={unpaid} />;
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
          <History order={order} />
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
