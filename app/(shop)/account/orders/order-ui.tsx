import Image from "next/image";
import { Shirt } from "lucide-react";
import { ORDER_STATUS_NAMES, type OrderStatus, type OrderView } from "@/app/lib/order-rules";

// A product's photo in an order, or a shirt drawn in its place. Sized by className. self-start: in a
// flex row, stretching to a taller row would override the 3:4 shape.
export function OrderItemPhoto({ image, className }: { image: string | null; className: string }) {
  return (
    <span className={`relative block aspect-3/4 shrink-0 self-start overflow-hidden rounded-lg bg-background ${className}`}>
      {image ? (
        <Image src={image} alt="" fill sizes="80px" className="object-cover" />
      ) : (
        <Shirt className="absolute inset-0 m-auto size-1/2 stroke-1 text-brand/40" aria-hidden="true" />
      )}
    </span>
  );
}

// "3 items"
export const itemCount = (order: OrderView) => `${order.count} ${order.count === 1 ? "item" : "items"}`;

// Where an order is, as a small label. The shop's admin panel uses it too.
export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  // Only the admin panel shows orders still waiting for payment
  if (status === "awaiting-payment") {
    return <span className="inline-flex rounded-full border px-2.5 py-0.5 text-xs font-bold whitespace-nowrap text-muted-foreground">Unpaid</span>;
  }
  const tone =
    status === "cancelled"
      ? "bg-destructive/10 text-destructive"
      : status === "delivered"
        ? "bg-primary text-primary-foreground"
        : "bg-primary/10 text-brand";
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap ${tone}`}>{ORDER_STATUS_NAMES[status]}</span>;
}
