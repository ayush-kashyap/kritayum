"use client";

import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { dangerButtonClass, secondaryButtonClass } from "@/app/components/forms/styles";
import { GENERIC_ERROR, sendJson } from "@/app/lib/api-client";

// Deletes a product straight from the list, after asking in a window over the page
export default function DeleteProductButton({ id, name }: { id: string; name: string }) {
  const [asking, setAsking] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setAsking(true)}
        aria-label={`Delete ${name}`}
        aria-haspopup="dialog"
        className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-destructive/50 px-3 py-1.5 text-sm font-bold whitespace-nowrap text-destructive hover:bg-destructive/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <Trash2 className="size-4" aria-hidden="true" />
        Delete
      </button>
      {asking && (
        <ConfirmDelete
          id={id}
          name={name}
          onCancel={() => {
            setAsking(false);
            // Back to the button that opened the window, so keyboard users don't lose their place
            buttonRef.current?.focus();
          }}
        />
      )}
    </>
  );
}

// A native <dialog>, so focus stays inside it and Escape closes it
function ConfirmDelete({ id, name, onCancel }: { id: string; name: string; onCancel: () => void }) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const titleId = useId();
  const textId = useId();
  const working = busy || pending;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    // Cancel first, so a stray Enter doesn't delete anything
    cancelRef.current?.focus();
  }, []);

  async function onDelete() {
    setBusy(true);
    setError(null);
    const { status, data } = await sendJson(`/api/admin/products/${id}`, "DELETE");
    // Gone already counts as done
    if (status === 200 || status === 404) {
      // The list again as it was (same filter, search and page), saying the product was deleted.
      // The window stays until the list has loaded without the product, which also removes it.
      const next = new URL(window.location.href);
      next.searchParams.delete("added");
      next.searchParams.set("deleted", "1");
      const address = `${next.pathname}${next.search}`;
      startTransition(() => {
        if (address === `${window.location.pathname}${window.location.search}`) router.refresh();
        else router.replace(address, { scroll: false });
      });
      setBusy(false);
      return;
    }
    setBusy(false);
    setError(data.error ?? GENERIC_ERROR);
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={textId}
      onClose={onCancel}
      // Escape does nothing while it's deleting
      onCancel={(event) => {
        if (working) event.preventDefault();
      }}
      className="m-auto w-[calc(100%-1.5rem)] max-w-md rounded-2xl border bg-background p-0 text-left text-foreground shadow-xl backdrop:bg-black/50"
    >
      <div className="p-6">
        <h2 id={titleId} className="text-xl font-bold text-brand">
          Delete this product?
        </h2>
        <p id={textId} className="mt-2 text-base text-muted-foreground">
          &ldquo;{name}&rdquo; will be removed for good. Customers who have it in their cart will see it as no longer
          available. To take it off the shop for a while, hide it instead.
        </p>
        {error && (
          <p role="alert" className="mt-3 text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button ref={cancelRef} type="button" className={secondaryButtonClass} disabled={working} onClick={() => dialogRef.current?.close()}>
            Cancel
          </button>
          <button type="button" className={dangerButtonClass} disabled={working} onClick={() => void onDelete()}>
            {working ? "Deleting…" : "Delete"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
