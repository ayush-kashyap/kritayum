"use client";

import { Shirt, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import PrintMockups, { type MockupPrint } from "@/app/components/print-mockup";

// "See it on the product" under a custom print's design, and the window with the design drawn on the
// product's photos
export default function PrintPreviewButton({ prints, forShop }: { prints: MockupPrint[]; forShop: boolean }) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-lg text-sm font-bold text-brand underline underline-offset-4 hover:no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <Shirt className="size-4" aria-hidden="true" />
        See it on the product
      </button>
      {open && (
        <PreviewDialog
          prints={prints}
          forShop={forShop}
          onClose={() => {
            setOpen(false);
            buttonRef.current?.focus();
          }}
        />
      )}
    </>
  );
}

// A native <dialog>, so focus stays inside it and Escape closes it
function PreviewDialog({ prints, forShop, onClose }: { prints: MockupPrint[]; forShop: boolean; onClose: () => void }) {
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={`${id}-title`}
      onClose={onClose}
      // A click on the dimmed page around the window closes it
      onClick={(event) => {
        if (event.target === dialogRef.current) dialogRef.current.close();
      }}
      className="m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-2xl overflow-y-auto overscroll-contain rounded-2xl border bg-background p-0 text-foreground shadow-xl backdrop:bg-black/50"
    >
      <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b bg-background px-5 py-4 sm:px-7">
        <h2 id={`${id}-title`} className="text-xl font-bold text-brand">
          {forShop ? "The customer's design on the product" : "Your design on the product"}
        </h2>
        <button
          type="button"
          className="-mr-2 flex cursor-pointer rounded-full p-2 hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-ring"
          aria-label="Close"
          onClick={() => dialogRef.current?.close()}
        >
          <X aria-hidden="true" />
        </button>
      </div>
      <div className="px-5 py-5 sm:px-7">
        <PrintMockups prints={prints} className={new Set(prints.map(({ spot }) => spot.image)).size > 1 ? "" : "mx-auto max-w-md"} />
        <p className="mt-3 text-sm text-muted-foreground">
          A preview on the product&apos;s photo: the printed piece&apos;s colours and placement can differ slightly.
        </p>
      </div>
    </dialog>
  );
}
