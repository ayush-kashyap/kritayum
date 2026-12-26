"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Share2, ShoppingBag } from "lucide-react";
import { useId, useRef, useState, useTransition } from "react";
import QuantityStepper from "@/app/components/forms/quantity-stepper";
import { labelClass, primaryButtonClass } from "@/app/components/forms/styles";
import { GENERIC_ERROR, sendJson } from "@/app/lib/api-client";
import { formatRupees, MAX_QUANTITY } from "@/app/lib/cart-rules";
import { isPrintArea, PRINT_AREAS, type Customisation } from "@/app/lib/custom-print";
import type { SizeChart } from "@/app/lib/size-chart";
import { soldOut, stockNote, type SizeStock } from "@/app/lib/stock";
import DesignPanel, { useDesign } from "./design-panel";
import RestockAlerts from "./restock-alerts";
import SizeChartButton from "./size-chart";

// Square, with the same outline as the site's secondary buttons
const shareButtonClass =
  "flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-primary/50 text-brand hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

type Outcome =
  | { kind: "added"; size: string; quantity: number; printed: boolean }
  | { kind: "copied" }
  | { kind: "error"; message: string }
  | null;

// Choosing a size and quantity, and for a product that can be customised, the customer's own
// design, and putting it in the bag, plus sharing its page. The cart's API checks the product, size
// and design again, and the header's bag count updates once it's saved.
export default function AddToBag({ productId, name, sizes, sizeChart, price, customisation, stock }: {
  productId: string;
  name: string;
  sizes: string[];
  sizeChart: SizeChart | null;
  price: number;
  customisation: Customisation | null;
  // Pieces left of each size; null when the product's stock isn't counted
  stock: SizeStock | null;
}) {
  const router = useRouter();
  const id = useId();
  const firstSizeRef = useRef<HTMLInputElement>(null);
  const left = (option: string) => stock?.[option] ?? null;
  const available = (option: string) => (left(option) ?? 1) > 0;
  // A product in one size needs no choosing, unless it's sold out
  const [size, setSize] = useState<string | null>(sizes.length === 1 && available(sizes[0]) ? sizes[0] : null);
  const [quantity, setQuantity] = useState(1);
  const [needsSize, setNeedsSize] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [pending, startTransition] = useTransition();
  const design = useDesign(productId, customisation);
  const sizeErrorId = `${id}-size-error`;

  const allGone = soldOut(stock);
  const soldOutSizes = sizes.filter((option) => !available(option));
  // Not more than are left of the chosen size
  const most = Math.max(1, Math.min(MAX_QUANTITY, size ? (left(size) ?? MAX_QUANTITY) : MAX_QUANTITY));
  const chosenNote = size ? stockNote(left(size)) : null;

  function add() {
    if (pending || allGone) return;
    if (!size) {
      setNeedsSize(true);
      firstSizeRef.current?.focus();
      return;
    }
    const ready = design.design();
    if (!ready.ok) {
      // The first thing still to do, in the order they're shown
      const { problems } = ready;
      const area = PRINT_AREAS.find((place) => problems[place]);
      const target = problems.areas ? `${id}-first-area` : area ? `${id}-upload-${area}` : `${id}-design-agreed`;
      const element = document.getElementById(target);
      element?.focus({ preventScroll: true });
      element?.closest("div,label")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setOutcome(null);
    startTransition(async () => {
      const { status, data } = await sendJson("/api/cart/items", "POST", {
        productId,
        size,
        quantity,
        ...(ready.design ? { design: ready.design } : {}),
      });
      if (status === 201) {
        setOutcome({ kind: "added", size, quantity, printed: Boolean(ready.design) });
        // Brings the header's bag count up to date. pending lasts until it has.
        router.refresh();
        return;
      }
      setOutcome({ kind: "error", message: data.error ?? GENERIC_ERROR });
      // An image the shop couldn't use is to be uploaded again
      if (isPrintArea(data.area) && (data.reason === "design-missing" || data.reason === "invalid-file")) {
        design.rejectImage(data.area, data.error ?? GENERIC_ERROR);
      }
      if (status === 401) design.signedOut();
      // Taken down, no longer in that size or printed there since the page loaded: show the product as it is now
      if (status === 404 || status === 409) router.refresh();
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
          {sizes.map((option) =>
            available(option) ? (
              <label
                key={option}
                className="flex h-12 min-w-12 cursor-pointer items-center justify-center rounded-xl border border-primary/50 px-4 font-bold text-foreground hover:border-primary has-checked:border-primary has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring"
              >
                <input
                  ref={option === sizes.find(available) ? firstSizeRef : undefined}
                  type="radio"
                  name={`${id}-size`}
                  value={option}
                  checked={size === option}
                  onChange={() => {
                    setSize(option);
                    setNeedsSize(false);
                    setOutcome(null);
                    // Not more than are left of it
                    setQuantity((count) => Math.max(1, Math.min(count, left(option) ?? count)));
                  }}
                  aria-describedby={needsSize ? sizeErrorId : undefined}
                  className="sr-only"
                />
                {option}
              </label>
            ) : (
              // Sold out: shown, crossed out, and can't be chosen
              <label
                key={option}
                title={`Size ${option} is sold out`}
                className="relative flex h-12 min-w-12 cursor-not-allowed items-center justify-center overflow-hidden rounded-xl border border-dashed border-primary/30 px-4 font-bold text-muted-foreground/70"
              >
                <input type="radio" name={`${id}-size`} value={option} disabled className="sr-only" />
                <span className="line-through decoration-1">{option}</span>
                <span className="sr-only">, sold out</span>
              </label>
            ),
          )}
        </div>
        {needsSize && (
          <p id={sizeErrorId} className="mt-2 text-sm text-destructive">
            Choose a size first
          </p>
        )}
        {allGone ? (
          <p className="mt-2 text-sm font-bold text-destructive">Sold out in every size for now.</p>
        ) : (
          chosenNote && <p className="mt-2 text-sm font-bold text-amber-700 dark:text-amber-400">{chosenNote} in size {size}</p>
        )}
      </fieldset>
      {soldOutSizes.length > 0 && <RestockAlerts productId={productId} sizes={soldOutSizes} open={allGone} />}

      <div className="mt-5">
        {/* The stepper is named "Quantity" for screen readers already */}
        <p aria-hidden="true" className={labelClass}>
          Quantity
        </p>
        <QuantityStepper
          label="Quantity"
          value={quantity}
          max={most}
          onChange={(count) => {
            setQuantity(count);
            setOutcome(null);
          }}
          className="mt-1.5"
        />
      </div>

      <DesignPanel state={design} price={price} id={id} />

      <div className="mt-6 flex gap-3">
        <button type="button" onClick={add} disabled={pending || allGone} className={`${primaryButtonClass} flex-1`}>
          <ShoppingBag className="size-5" aria-hidden="true" />
          {allGone
            ? "Sold out"
            : pending
              ? "Adding…"
              : design.wanted && design.extra > 0
                ? `Add to bag · ${formatRupees(price + design.extra)}`
                : "Add to bag"}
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
              {outcome.printed && ", printed with your design"}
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
