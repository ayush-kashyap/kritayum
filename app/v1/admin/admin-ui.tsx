import Image from "next/image";
import Link from "next/link";
import { ChevronLeft, Shirt } from "lucide-react";
import type { ReactNode } from "react";
import RetryButton from "@/app/(shop)/account/retry-button";
import { formatRupees } from "@/app/lib/cart-rules";
import { firstPhoto, percentOff } from "@/app/lib/product-view";

// Pieces shared by the admin pages

// Shown in place of a page's content while the database can't be reached
export function AdminUnavailable() {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-destructive/40 bg-destructive/5 p-5"
    >
      <p className="text-destructive">We can&apos;t reach the database right now. Please try again in a moment.</p>
      <RetryButton />
    </div>
  );
}

export function StatusBadge({ visible }: { visible: boolean }) {
  return visible ? (
    <span className="inline-flex rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-bold whitespace-nowrap text-brand">
      In the shop
    </span>
  ) : (
    <span className="inline-flex rounded-full border border-dashed border-muted-foreground/60 px-2.5 py-0.5 text-xs font-bold whitespace-nowrap text-muted-foreground">
      Hidden
    </span>
  );
}

// The product's main photo, small, or a drawn shirt when it has none
export function ProductThumb({ images, className = "w-10" }: { images: string[]; className?: string }) {
  const photo = firstPhoto(images);
  return (
    <span className={`relative block aspect-3/4 shrink-0 overflow-hidden rounded-lg bg-primary/10 ${className}`}>
      {photo ? (
        <Image src={photo} alt="" fill sizes="64px" className="object-cover" />
      ) : (
        <Shirt className="absolute inset-0 m-auto size-1/2 stroke-1 text-brand/40" aria-hidden="true" />
      )}
    </span>
  );
}

export function PriceText({ price, mrp }: { price: number; mrp: number | null }) {
  const off = mrp === null ? 0 : percentOff(price, mrp);
  return (
    <span className="whitespace-nowrap">
      <span className="font-bold">{formatRupees(price)}</span>
      {off > 0 && mrp !== null && (
        <>
          {" "}
          <s className="text-muted-foreground">
            <span className="sr-only">MRP </span>
            {formatRupees(mrp)}
          </s>{" "}
          <span className="font-bold text-destructive">{off}% off</span>
        </>
      )}
    </span>
  );
}

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="-ml-1 mb-5 inline-flex items-center gap-1 py-1 text-sm font-bold text-brand hover:underline focus-visible:outline-2 focus-visible:outline-ring"
    >
      <ChevronLeft className="size-4" aria-hidden="true" />
      {children}
    </Link>
  );
}

const dates = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

// "16 Dec 2026", in India's time
export function formatDate(iso: string) {
  return dates.format(new Date(iso));
}

const datesWithTime = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

// "16 Dec 2026, 3:45 pm", in India's time
export function formatDateTime(iso: string) {
  return datesWithTime.format(new Date(iso));
}
