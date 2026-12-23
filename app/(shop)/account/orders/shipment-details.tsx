import { ExternalLink, Truck } from "lucide-react";
import type { Shipment } from "@/app/lib/shipment";

// The courier, tracking number and tracking link of an order on its way, as far as the shop gave
// them. Shared by the customer's order page and the admin panel.
export default function ShipmentDetails({ shipment, delivered = false, className = "" }: {
  shipment: Shipment;
  delivered?: boolean;
  className?: string;
}) {
  const { courier, trackingNumber, trackingUrl } = shipment;
  return (
    <div className={`rounded-xl border border-primary/30 bg-background/60 p-4 ${className}`}>
      <p className="flex items-start gap-2 font-bold">
        <Truck className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
        <span className="min-w-0 wrap-break-word">
          {courier ? `${delivered ? "Delivered by" : "Sent with"} ${courier}` : delivered ? "Delivered" : "On its way"}
        </span>
      </p>
      {trackingNumber && (
        <p className="mt-1 pl-6 text-sm text-muted-foreground">
          Tracking number <span className="font-bold break-all text-foreground select-all">{trackingNumber}</span>
        </p>
      )}
      {trackingUrl && (
        <a
          href={trackingUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 ml-6 inline-flex items-center gap-1.5 text-sm font-bold text-brand underline underline-offset-4 hover:opacity-80"
        >
          Track your parcel
          <ExternalLink className="size-3.5" aria-hidden="true" />
          <span className="sr-only">(opens in a new tab)</span>
        </a>
      )}
    </div>
  );
}
