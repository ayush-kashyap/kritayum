"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Share2, ShoppingBag } from "lucide-react";
import { useId, useRef, useState, useTransition } from "react";
import QuantityStepper from "@/app/components/forms/quantity-stepper";
import { labelClass, primaryButtonClass } from "@/app/components/forms/styles";
import { GENERIC_ERROR, sendJson } from "@/app/lib/api-client";
import type { SizeChart } from "@/app/lib/size-chart";
import SizeChartButton from "./size-chart";

// Square, with the same outline as the site's secondary buttons
const shareButtonClass =
  "flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-primary/50 text-brand hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

type Outcome =
  | { kind: "added"; size: string; quantity: number }
  | { kind: "copied" }
  | { kind: "error"; message: string }
  | null;

// Choosing a size and quantity and putting the product in the bag, plus sharing its page. The
// cart's API checks the product and size again, and the header's bag count updates once it's saved.
export default function AddToBag({ productId, name, sizes, sizeChart }: {
  productId: string;
  name: string;
  sizes: string[];
  sizeChart: SizeChart | null;
}) {
  const router = useRouter();
  const id = useId();
  const firstSizeRef = useRef<HTMLInputElement>(null);
  // A product in one size needs no choosing
  const [size, setSize] = useState<string | null>(sizes.length === 1 ? sizes[0] : null);
  const [quantity, setQuantity] = useState(1);
  const [needsSize, setNeedsSize] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [pending, startTransition] = useTransition();
  const sizeErrorId = `${id}-size-error`;

  function add() {
    if (pending) return;
    if (!size) {
      setNeedsSize(true);
      firstSizeRef.current?.focus();
      return;
    }
    setOutcome(null);
    startTransition(async () => {
      const { status, data } = await sendJson("/api/cart/items", "POST", { productId, size, quantity });
      if (status === 201) {
        setOutcome({ kind: "added", size, quantity });
        // Brings the header's bag count up to date. pending lasts until it has.
        router.refresh();
        return;
      }
      setOutcome({ kind: "error", message: data.error ?? GENERIC_ERROR });
      // Taken down or no longer in that size since the page loaded: show the product as it is now
      if (status === 404) router.refresh();
    });
  }

  // The phone's own share sheet (WhatsApp and the rest) where there is one, otherwise a copied link
  async function share() {
    const url = window.location.href;
    if (typeof navigator.share === "function") {
      // Closing the share sheet without sharing also lands in catch, and needs no message
      await navigator.share({ title: name, url }).catch(() => {});
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setOutcome({ kind: "copied" });
    } catch {
      setOutcome({ kind: "error", message: "Couldn't copy the link. Copy it from the address bar instead." });
    }
  }

  return (
    <div>
      {/* The size chart's button shares the legend's line; the group is named by the legend's words alone */}
      <fieldset aria-labelledby={`${id}-size-label`}>
        <legend className="flex w-full flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm font-bold">
          <span id={`${id}-size-label`}>
            Size{size && sizes.length > 1 && <span className="font-normal text-muted-foreground">: {size}</span>}
          </span>
          {sizeChart && <SizeChartButton chart={sizeChart} name={name} chosenSize={size} />}
        </legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {sizes.map((option, index) => (
            <label
              key={option}
              className="flex h-12 min-w-12 cursor-pointer items-center justify-center rounded-xl border border-primary/50 px-4 font-bold text-foreground hover:border-primary has-checked:border-primary has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring"
            >
              <input
                ref={index === 0 ? firstSizeRef : undefined}
                type="radio"
                name={`${id}-size`}
                value={option}
                checked={size === option}
                onChange={() => {
                  setSize(option);
                  setNeedsSize(false);
                  setOutcome(null);
                }}
                aria-describedby={needsSize ? sizeErrorId : undefined}
                className="sr-only"
              />
              {option}
            </label>
          ))}
        </div>
        {needsSize && (
          <p id={sizeErrorId} className="mt-2 text-sm text-destructive">
            Choose a size first
          </p>
        )}
      </fieldset>

      <div className="mt-5">
        {/* The stepper is named "Quantity" for screen readers already */}
        <p aria-hidden="true" className={labelClass}>
          Quantity
        </p>
        <QuantityStepper
          label="Quantity"
          value={quantity}
          onChange={(count) => {
            setQuantity(count);
            setOutcome(null);
          }}
          className="mt-1.5"
        />
      </div>

      <div className="mt-6 flex gap-3">
        <button type="button" onClick={add} disabled={pending} className={`${primaryButtonClass} flex-1`}>
          <ShoppingBag className="size-5" aria-hidden="true" />
          {pending ? "Adding…" : "Add to bag"}
        </button>
        <button type="button" onClick={share} className={shareButtonClass}>
          <Share2 className="size-5" aria-hidden="true" />
          <span className="sr-only">Share this product</span>
        </button>
      </div>

      {/* Always there, so screen readers hear what's put in it */}
      <div role="status" className="empty:hidden">
        {outcome?.kind === "added" && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl bg-primary/10 px-4 py-3">
            <p className="flex items-center gap-2 text-foreground">
              <Check className="size-5 shrink-0 text-brand" aria-hidden="true" />
              Added to your bag: size {outcome.size}, quantity {outcome.quantity}
            </p>
            <Link href="/cart" className="flex items-center gap-1 font-bold text-brand underline underline-offset-4">
              Go to bag
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
        )}
        {outcome?.kind === "copied" && <p className="mt-3 text-sm text-muted-foreground">Link copied. Paste it to share.</p>}
      </div>
      {outcome?.kind === "error" && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {outcome.message}
        </p>
      )}
    </div>
  );
}
