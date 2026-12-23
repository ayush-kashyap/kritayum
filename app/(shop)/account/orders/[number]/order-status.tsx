import { Check, X } from "lucide-react";
import { formatRupees } from "@/app/lib/cart-rules";
import {
  CANCEL_REASONS,
  formatOrderDate,
  isCancelReason,
  ORDER_STATUS_NAMES,
  ORDER_STEPS,
  type OrderStep,
  type OrderView,
} from "@/app/lib/order-rules";
import ShipmentDetails from "../shipment-details";
import CancelOrder from "./cancel-order";

// The order's steps, each with the date it was reached: done ones ticked, the current one marked.
// A cancelled order shows the steps it reached, then the cancellation. With the way to cancel, when
// the order can still be cancelled. Shared with the admin panel (without the cancel button).
export function OrderSteps({ order }: { order: OrderView }) {
  const cancelled = order.status === "cancelled";
  const reached = cancelled ? ORDER_STEPS.filter((step) => order.stepDates[step]) : ORDER_STEPS;
  const currentIndex = cancelled ? -1 : ORDER_STEPS.indexOf(order.status as OrderStep);
  const entries = reached.map((step, index) => ({
    key: step,
    name: ORDER_STATUS_NAMES[step],
    at: order.stepDates[step] ?? null,
    state: cancelled || index < currentIndex ? "done" : index === currentIndex ? "current" : "next",
  }));

  return (
    <ol className="mt-4">
      {entries.map((entry, index) => {
        const last = index === entries.length - 1 && !cancelled;
        return (
          <li key={entry.key} className="relative flex gap-3 pb-5 last:pb-0" aria-current={entry.state === "current" ? "step" : undefined}>
            {!last && (
              <span
                aria-hidden="true"
                className={`absolute top-7 bottom-0 left-3 w-0.5 -translate-x-1/2 ${entry.state === "done" ? "bg-primary" : "bg-border"}`}
              />
            )}
            <span
              aria-hidden="true"
              className={`relative flex size-6 shrink-0 items-center justify-center rounded-full ${
                entry.state === "next" ? "border-2 border-border bg-card" : "bg-primary text-primary-foreground"
              } ${entry.state === "current" ? "ring-4 ring-primary/20" : ""}`}
            >
              {entry.state !== "next" && <Check className="size-3.5" strokeWidth={3} />}
            </span>
            <span className="min-w-0">
              <span className={`block font-bold ${entry.state === "next" ? "text-muted-foreground" : "text-foreground"}`}>
                {entry.name}
                {entry.state !== "next" && <span className="sr-only">{entry.state === "current" ? " (where it is now)" : " (done)"}</span>}
              </span>
              {entry.at && <span className="block text-sm text-muted-foreground">{formatOrderDate(entry.at)}</span>}
            </span>
          </li>
        );
      })}
      {cancelled && order.cancellation && (
        <li className="relative flex gap-3" aria-current="step">
          <span aria-hidden="true" className="relative flex size-6 shrink-0 items-center justify-center rounded-full bg-destructive text-destructive-foreground">
            <X className="size-3.5" strokeWidth={3} />
          </span>
          <span className="min-w-0">
            <span className="block font-bold text-destructive">
              {order.cancellation.by === "shop" ? "Cancelled by Kritayum" : "Cancelled"}
            </span>
            <span className="block text-sm text-muted-foreground">{formatOrderDate(order.cancellation.at)}</span>
            {order.cancellation.reason && (
              <span className="mt-1 block text-sm text-foreground/80">
                {isCancelReason(order.cancellation.reason) ? CANCEL_REASONS[order.cancellation.reason] : order.cancellation.reason}
              </span>
            )}
          </span>
        </li>
      )}
    </ol>
  );
}

// What the customer is told about cancelling, under the steps
function cancelNote(order: OrderView, cancellable: { allowed: boolean; charge: number }, shippedCharge: number) {
  if (order.status === "cancelled" || order.status === "delivered") return null;
  if (!cancellable.allowed) return "It has shipped, so it can't be cancelled any more.";
  if (cancellable.charge > 0) return `It has shipped, so cancelling now costs ${formatRupees(cancellable.charge)}, taken from your refund.`;
  if (order.paymentMethod === "online" && shippedCharge > 0) {
    return `Free to cancel until it ships. After that, ${formatRupees(Math.min(shippedCharge, order.total))} comes out of your refund.`;
  }
  return "Free to cancel until it ships.";
}

// The steps once it has left the shop, when its courier details are shown
const SENT = new Set<string>(["shipped", "out-for-delivery", "delivered"]);

export default function OrderStatus({ order, cancellable, shippedCharge }: {
  order: OrderView;
  // From cancellationFor, worked out on the server with the shop's charge
  cancellable: { allowed: boolean; charge: number };
  shippedCharge: number;
}) {
  const note = cancelNote(order, cancellable, shippedCharge);
  return (
    <section aria-labelledby="status-heading" className="rounded-2xl border bg-card p-5 sm:p-6">
      <h2 id="status-heading" className="text-xl font-bold text-brand">
        Order status
      </h2>
      <OrderSteps order={order} />
      {order.shipment && SENT.has(order.status) && (
        <ShipmentDetails shipment={order.shipment} delivered={order.status === "delivered"} className="mt-5" />
      )}
      {(note || cancellable.allowed) && (
        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3 border-t pt-5">
          {cancellable.allowed && <CancelOrder order={order} charge={cancellable.charge} />}
          {note && <p className="min-w-0 flex-1 basis-56 text-sm text-muted-foreground">{note}</p>}
        </div>
      )}
    </section>
  );
}
