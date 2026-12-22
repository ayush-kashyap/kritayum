"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { useEffect, useId, useRef, useState, useTransition, type FocusEvent } from "react";
import { GENERIC_ERROR, sendJson } from "@/app/lib/api-client";
import { DeliveryLabel, deliveryBoxClass, type DeliveryVariant } from "./delivery-label";

// A saved address, with only what the picker shows
export type PickerAddress = { id: string; fullName: string; line1: string; city: string; pincode: string; isDefault: boolean };

const ADD_ADDRESS_PATH = "/account/addresses?add=1";

const panelClass: Record<DeliveryVariant, string> = {
  // Lined up with the button's right edge, as it sits near the right of the screen
  "top-row": "right-0 mt-1 w-80",
  // Across the screen on phones; under the strip's start on wider screens
  strip: "inset-x-0 sm:right-auto sm:left-4 sm:w-96",
};

const footerLinkClass =
  "flex items-center gap-2 px-4 py-2.5 font-bold text-brand hover:bg-primary/5 focus-visible:bg-primary/5 focus-visible:outline-none";

// "Delivering to" with the default address. Opens a list of the customer's saved addresses, and the
// one they pick becomes the default, so they can change where orders go without leaving the page.
export default function DeliveryPicker({ variant, addresses, canAdd }: {
  variant: DeliveryVariant;
  // Always holds the default address
  addresses: PickerAddress[];
  // Whether there's room for another address
  canAdd: boolean;
}) {
  const router = useRouter();
  const panelId = useId();
  const headingId = useId();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [choosing, setChoosing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  // Set after a pick, so the button gets the focus back when the list closes
  const refocus = useRef(false);

  const current = addresses.find((address) => address.isDefault) ?? addresses[0];
  const firstName = current.fullName.trim().split(/\s+/)[0];

  // The page comes back with the new default after a pick: the list has done its job
  const [shownId, setShownId] = useState(current.id);
  if (current.id !== shownId) {
    setShownId(current.id);
    setOpen(false);
    setChoosing(null);
  }

  useEffect(() => {
    if (!open && refocus.current) {
      refocus.current = false;
      buttonRef.current?.focus();
    }
  }, [open]);

  // Escape, or a click or tap anywhere else, closes the list
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  // Tabbing out of the list closes it too
  function onBlur(event: FocusEvent) {
    if (!wrapperRef.current?.contains(event.relatedTarget as Node | null)) setOpen(false);
  }

  function choose(address: PickerAddress) {
    if (saving) return;
    if (address.id === current.id) {
      setOpen(false);
      buttonRef.current?.focus();
      return;
    }
    setError(null);
    setChoosing(address.id);
    startSaving(async () => {
      const { status, data } = await sendJson(`/api/account/addresses/${address.id}`, "PATCH", { isDefault: true });
      if (status === 200) {
        refocus.current = true;
        // Brings the header, and the addresses page if it's open, up to date. Saving lasts until it has.
        router.refresh();
        return;
      }
      setError(data.error ?? GENERIC_ERROR);
      setChoosing(null);
    });
  }

  // The default first, then the rest in the order they were added, as on the addresses page
  const sorted = [...addresses].sort((a, b) => Number(b.isDefault) - Number(a.isDefault));

  return (
    <div ref={wrapperRef} className={`relative ${variant === "top-row" ? "flex min-w-0" : ""}`} onBlur={onBlur}>
      <button
        ref={buttonRef}
        type="button"
        className={deliveryBoxClass[variant]}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          setError(null);
          setOpen((isOpen) => !isOpen);
        }}
      >
        <DeliveryLabel variant={variant} top={`Delivering to ${firstName}`} main={`${current.city} ${current.pincode}`} arrow />
        <span className="sr-only">, change address</span>
      </button>

      {open && (
        <div
          id={panelId}
          role="region"
          aria-labelledby={headingId}
          // Focusable, so clicking its text doesn't count as leaving the list
          tabIndex={-1}
          className={`absolute top-full z-50 overflow-hidden rounded-xl border bg-card text-card-foreground shadow-lg outline-none ${panelClass[variant]}`}
        >
          <div className="border-b px-4 py-3">
            <h2 id={headingId} className="font-bold text-brand">
              Choose a delivery address
            </h2>
            <p className="text-sm text-muted-foreground">The one you choose becomes your default.</p>
          </div>

          <ul className="max-h-[min(22rem,55dvh)] overflow-y-auto overscroll-contain py-1">
            {sorted.map((address) => {
              const isCurrent = address.id === current.id;
              const isChoosing = saving && choosing === address.id;
              return (
                <li key={address.id}>
                  {/* aria-disabled rather than disabled while saving, so the focus stays where it is */}
                  <button
                    type="button"
                    className="flex w-full cursor-pointer items-start gap-3 px-4 py-2.5 text-left hover:bg-primary/5 focus-visible:bg-primary/5 focus-visible:outline-none aria-disabled:cursor-progress"
                    aria-current={isCurrent || undefined}
                    aria-disabled={saving || undefined}
                    onClick={() => choose(address)}
                  >
                    <span
                      aria-hidden="true"
                      className={`mt-1 flex size-4 shrink-0 items-center justify-center rounded-full border-2 ${isCurrent || isChoosing ? "border-primary" : "border-muted-foreground/60"}`}
                    >
                      {(isCurrent || isChoosing) && <span className="size-1.5 rounded-full bg-primary" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate font-bold">{address.fullName}</span>
                        {isCurrent && (
                          <span className="shrink-0 rounded-full bg-primary px-2 py-px text-xs font-bold text-primary-foreground">
                            Default
                          </span>
                        )}
                      </span>
                      <span className="block truncate text-sm text-muted-foreground">{address.line1}</span>
                      <span className="block text-sm text-muted-foreground">
                        {address.city} {address.pincode}
                      </span>
                      {isChoosing && <span className="mt-0.5 block text-sm font-bold text-brand">Saving…</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          {error && (
            <p role="alert" className="border-t px-4 py-2.5 text-sm text-destructive">
              {error}
            </p>
          )}

          <div className="border-t py-1 text-sm">
            {canAdd && (
              <Link href={ADD_ADDRESS_PATH} className={footerLinkClass} onClick={() => setOpen(false)}>
                <Plus className="size-4" aria-hidden="true" />
                Add a new address
              </Link>
            )}
            <Link href="/account/addresses" className={footerLinkClass} onClick={() => setOpen(false)}>
              Manage addresses
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
