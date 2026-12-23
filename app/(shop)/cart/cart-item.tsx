"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, CircleAlert, ShoppingBag, X } from "lucide-react";
import {
  createContext,
  startTransition,
  use,
  useEffect,
  useId,
  useMemo,
  useOptimistic,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { GENERIC_ERROR, sendJson } from "@/app/lib/api-client";
import DesignSummary from "@/app/components/design-summary";
import QuantityStepper from "@/app/components/forms/quantity-stepper";
import { cartItemKey, formatRupees, MAX_QUANTITY, type CartItemView, type UnavailableItemView } from "@/app/lib/cart-rules";
import { productPath } from "@/app/lib/product-view";
import { stockNote } from "@/app/lib/stock";

const CART_ITEMS_API = "/api/cart/items";

// The browser's own arrow is hidden and drawn instead, as in the site's other dropdowns, with the
// same outline as the quantity buttons beside it. As wide as the size shown, where browsers can do
// that, not as the longest choice in the list, like "M (in your cart)".
const selectClass =
  "h-9 min-w-16 cursor-pointer appearance-none field-sizing-content rounded-lg border border-primary/50 bg-transparent pr-8 pl-3 text-sm font-bold text-foreground hover:border-primary focus:border-primary focus:ring-2 focus:ring-ring/60 focus:outline-none";

// After a size change the item's row is a new one (or, when that size was already in the cart, the
// row it joined), so the focus is handed to it once the page has caught up, with a note to show there.
type SizeChange = { key: string; note: string | null };
const CartChanges = createContext<{
  change: SizeChange | null;
  // Says what a change did, and hands the focus to its row; null when a new change starts
  announce: (change: SizeChange | null) => void;
  // Whether the row with this key is to take the focus now. Once only.
  claimFocus: (key: string) => boolean;
} | null>(null);

export function CartChangesProvider({ children }: { children: ReactNode }) {
  const [change, setChange] = useState<SizeChange | null>(null);
  // The row to focus until it has been, kept apart from the note, which stays
  const focusKey = useRef<string | null>(null);
  const value = useMemo(
    () => ({
      change,
      announce(next: SizeChange | null) {
        focusKey.current = next?.key ?? null;
        setChange(next);
      },
      claimFocus(key: string) {
        if (focusKey.current !== key) return false;
        focusKey.current = null;
        return true;
      },
    }),
    [change],
  );
  return <CartChanges value={value}>{children}</CartChanges>;
}

// Sends a change to an item, then brings the page (and the header's count) up to date.
// pending lasts until the page has caught up, so the change never seems to undo itself.
function useCartChange(item: { productId: string; size: string; design: string | null }) {
  const router = useRouter();
  const [pending, startChange] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const changes = use(CartChanges);

  // afterSave runs with the refresh, as one update
  function send(method: "PATCH" | "DELETE", change: object, showChange: () => void, afterSave?: () => void) {
    if (pending) return;
    setError(null);
    changes?.announce(null);
    startChange(async () => {
      showChange();
      const { status, data } = await sendJson(CART_ITEMS_API, method, {
        productId: item.productId,
        size: item.size,
        design: item.design,
        ...change,
      });
      if (status === 200) {
        // The removed item's button goes with it: the heading keeps the keyboard's place on the page
        if (method === "DELETE") document.getElementById("cart-heading")?.focus();
        startTransition(() => {
          afterSave?.();
          router.refresh();
        });
        return;
      }
      setError(data.error ?? GENERIC_ERROR);
      // The cart changed elsewhere, such as in another tab: show it as it is now
      if (status === 404) router.refresh();
    });
  }

  return { pending, error, send, changes };
}

function ItemError({ error }: { error: string | null }) {
  return error ? (
    <p role="alert" className="mt-2 text-sm text-destructive">
      {error}
    </p>
  ) : null;
}

// An item in the cart: its photo, name, size, quantity and price, with ways to change them.
// alsoInCart: the product's other sizes in the cart (with the same design, or none), which a size
// change joins.
export function CartItem({ item, alsoInCart }: { item: CartItemView; alsoInCart: { size: string; quantity: number }[] }) {
  const nameId = useId();
  const noteId = useId();
  const { pending, error, send, changes } = useCartChange({ productId: item.productId, size: item.size, design: item.design?.id ?? null });
  const sizeSelect = useRef<HTMLSelectElement>(null);
  const key = cartItemKey(item);
  const note = changes?.change?.key === key ? changes.change.note : null;

  // Takes the focus after a size change brought the item here
  useEffect(() => {
    if (changes?.claimFocus(key)) sizeSelect.current?.focus();
  }, [changes, key, item]);

  function changeSize(newSize: string) {
    const joins = alsoInCart.find((other) => other.size === newSize);
    const together = joins ? Math.min(joins.quantity + item.quantity, MAX_QUANTITY) : 0;
    const target = cartItemKey({ productId: item.productId, size: newSize, design: item.design });
    send(
      "PATCH",
      { newSize },
      () => showChange({ ...item, size: newSize }),
      () =>
        changes?.announce({
          key: target,
          note: joins
            ? `Size ${newSize} was already in your cart, so they're together now: ${together} in size ${newSize}${
                together === MAX_QUANTITY ? ", the most you can order at once" : ""
              }.`
            : null,
        }),
    );
  }
  // The change shows straight away, while it's saved
  const [shown, showChange] = useOptimistic(item);
  const [removing, showRemoving] = useOptimistic(false);

  const linePrice = shown.price * shown.quantity;
  const lineMrp = shown.mrp * shown.quantity;
  const percentOff = Math.round(((shown.mrp - shown.price) / shown.mrp) * 100);

  return (
    <article
      aria-labelledby={nameId}
      aria-busy={pending}
      className={`flex gap-4 rounded-2xl border bg-card p-4 transition-opacity sm:gap-5 sm:p-5 ${pending ? "opacity-60" : ""}`}
    >
      {/* The photo leads to the product's page too. The name's link already says where, so this one is skipped by keyboards and screen readers. */}
      <Link
        href={productPath(shown.slug)}
        tabIndex={-1}
        aria-hidden="true"
        className="relative aspect-3/4 w-24 shrink-0 self-start overflow-hidden rounded-xl bg-primary/10 sm:w-28"
      >
        {shown.image ? (
          <Image src={shown.image} alt="" fill sizes="112px" className="object-cover" />
        ) : (
          <ShoppingBag className="absolute inset-0 m-auto size-8 text-brand/40" />
        )}
      </Link>

      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 id={nameId} className="font-bold wrap-break-word text-foreground">
              <Link href={productPath(shown.slug)} className="hover:underline">
                {shown.name}
              </Link>
            </h3>
            {shown.colour && <p className="text-sm text-muted-foreground">{shown.colour}</p>}
          </div>
          <button
            type="button"
            className="-mt-2 -mr-2 flex shrink-0 cursor-pointer rounded-lg p-2 text-muted-foreground hover:bg-primary/5 hover:text-brand focus-visible:outline-2 focus-visible:outline-ring"
            aria-label={`Remove ${shown.name}, size ${shown.size}${shown.design ? ", printed with your design" : ""}, from your cart`}
            onClick={() => send("DELETE", {}, () => showRemoving(true))}
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
          {shown.sizes.length > 1 ? (
            <label className="flex items-center gap-1.5 text-sm text-muted-foreground">
              Size
              <span className="relative">
                <select
                  ref={sizeSelect}
                  className={selectClass}
                  aria-label={`Size of ${shown.name}`}
                  aria-describedby={note ? noteId : undefined}
                  value={shown.size}
                  onChange={(event) => changeSize(event.target.value)}
                >
                  {shown.sizes.map((size) => {
                    const gone = size !== shown.size && shown.soldOutSizes.includes(size);
                    return (
                      <option key={size} value={size} disabled={gone}>
                        {gone ? `${size} (sold out)` : alsoInCart.some((other) => other.size === size) ? `${size} (in your cart)` : size}
                      </option>
                    );
                  })}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute top-1/2 right-2 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
              </span>
            </label>
          ) : (
            <p className="flex h-9 items-center text-sm text-muted-foreground">
              Size&nbsp;<span className="font-bold text-foreground">{shown.size}</span>
            </p>
          )}
          <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
            {/* The stepper is named after the item for screen readers already */}
            <span aria-hidden="true">Qty</span>
            <QuantityStepper
              size="sm"
              label={`Quantity of ${shown.name}`}
              value={shown.quantity}
              // Not more than are left; fewer is always fine
              max={Math.max(shown.quantity, Math.min(MAX_QUANTITY, shown.stockLeft ?? MAX_QUANTITY))}
              // One change at a time: the next press waits until this one is saved
              disabled={pending}
              onChange={(quantity) => send("PATCH", { quantity }, () => showChange({ ...item, quantity }))}
            />
          </div>
        </div>

        <p className="mt-3 flex flex-wrap items-baseline gap-x-2">
          <span className="text-lg font-bold text-foreground">{formatRupees(linePrice)}</span>
          {percentOff > 0 && (
            <>
              <s className="text-sm text-muted-foreground">
                <span className="sr-only">MRP </span>
                {formatRupees(lineMrp)}
              </s>
              <span className="text-sm font-bold text-destructive">{percentOff}% off</span>
            </>
          )}
        </p>
        {shown.quantity > 1 && <p className="text-sm text-muted-foreground">{formatRupees(shown.price)} each</p>}
        {item.stockProblem ? (
          <p className="mt-2 flex gap-1.5 text-sm font-bold text-destructive">
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {item.stockProblem}
          </p>
        ) : (
          stockNote(item.stockLeft) && (
            <p className="mt-1 text-sm font-bold text-amber-700 dark:text-amber-400">
              {stockNote(item.stockLeft)} in size {item.size}
            </p>
          )
        )}
        {shown.design && <DesignSummary design={shown.design} />}
        {/* Counted once in the price details, however many are bought (shippingFor in cart-rules.ts) */}
        {shown.shippingFee > 0 && (
          <p className="text-sm text-muted-foreground">{formatRupees(shown.shippingFee)} shipping, once per order</p>
        )}
        {removing && <p className="mt-2 text-sm text-muted-foreground">Removing…</p>}
        {note && (
          <p id={noteId} className="mt-2 rounded-lg bg-primary/10 px-3 py-2 text-sm text-foreground">
            {note}
          </p>
        )}
        <ItemError error={error} />
      </div>
    </article>
  );
}

// An item that can't be bought any more. It only offers to be removed.
export function UnavailableCartItem({ item }: { item: UnavailableItemView }) {
  const { pending, error, send } = useCartChange(item);
  const [removing, showRemoving] = useOptimistic(false);
  const name = item.name ?? "An item that's no longer sold";

  return (
    <div
      aria-busy={pending}
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-2xl border border-dashed p-4"
    >
      <div className="min-w-0">
        <p className="font-bold wrap-break-word text-muted-foreground">{name}</p>
        <p className="text-sm text-muted-foreground">
          Size {item.size}
          {item.design && " · Printed with your design"}
        </p>
        {item.reason && <p className="text-sm text-muted-foreground">{item.reason}</p>}
        <ItemError error={error} />
      </div>
      <button
        type="button"
        className="cursor-pointer rounded-lg border border-primary/50 px-3 py-1.5 text-sm font-bold text-brand hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        aria-label={`Remove ${name}, size ${item.size}${item.design ? ", printed with your design" : ""}, from your cart`}
        onClick={() => send("DELETE", {}, () => showRemoving(true))}
      >
        {removing ? "Removing…" : "Remove"}
      </button>
    </div>
  );
}
