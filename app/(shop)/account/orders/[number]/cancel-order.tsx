"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { X } from "lucide-react";
import Select from "@/app/components/forms/select";
import { dangerButtonClass, labelClass, secondaryButtonClass } from "@/app/components/forms/styles";
import { GENERIC_ERROR, sendJson } from "@/app/lib/api-client";
import { formatRupees } from "@/app/lib/cart-rules";
import { CANCEL_REASONS, type CancelReason, type OrderView } from "@/app/lib/order-rules";

// The "Cancel order" button, and the window that asks to confirm it. charge is what cancelling costs
// now (0 when free), as the server worked it out; the server checks it again.
export default function CancelOrder({ order, charge }: { order: OrderView; charge: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="inline-flex h-10 cursor-pointer items-center rounded-xl border border-destructive/60 px-4 text-sm font-bold text-destructive hover:bg-destructive/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        onClick={() => setOpen(true)}
      >
        Cancel order
      </button>
      {open && <CancelDialog order={order} charge={charge} onClose={() => setOpen(false)} />}
    </>
  );
}

function CancelDialog({ order, charge, onClose }: { order: OrderView; charge: number; onClose: () => void }) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [reason, setReason] = useState<CancelReason | "">("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const { status, data } = await sendJson(`/api/orders/${order.number}/cancel`, "POST", { expectedCharge: charge, reason: reason || null });
    if (status === 200) {
      router.refresh();
      dialogRef.current?.close();
      return;
    }
    setBusy(false);
    setError(data.error ?? GENERIC_ERROR);
    // The order or the charge changed: the page shows what's true now
    if (status === 409) router.refresh();
  }

  const refund = order.paymentMethod === "online" ? order.total - charge : 0;
  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={`${id}-title`}
      onClose={onClose}
      className="m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-md overflow-y-auto overscroll-contain rounded-2xl border bg-background p-0 text-foreground shadow-xl backdrop:bg-black/50"
    >
      <form onSubmit={onSubmit} noValidate>
        <div className="flex items-center justify-between gap-4 border-b px-5 py-4 sm:px-6">
          <h2 id={`${id}-title`} className="text-xl font-bold text-brand">
            Cancel this order?
          </h2>
          <button
            type="button"
            className="-mr-2 flex cursor-pointer rounded-full p-2 hover:bg-primary/5"
            aria-label="Close"
            onClick={() => dialogRef.current?.close()}
          >
            <X aria-hidden="true" />
          </button>
        </div>
        <div className="space-y-5 px-5 py-5 sm:px-6">
          <p className="text-foreground/80">
            {charge > 0
              ? `Order ${order.number} has shipped, so a ${formatRupees(charge)} cancellation charge applies. We'll refund ${formatRupees(refund)}.`
              : refund > 0
                ? `Order ${order.number} will be cancelled, and we'll refund ${formatRupees(refund)}.`
                : `Order ${order.number} will be cancelled. You won't be charged anything.`}
          </p>
          <div>
            <label className={labelClass} htmlFor={`${id}-reason`}>
              Reason <span className="font-normal text-muted-foreground">(optional)</span>
            </label>
            <Select id={`${id}-reason`} value={reason} onChange={(event) => setReason(event.target.value as CancelReason | "")}>
              <option value="">Choose a reason</option>
              {Object.entries(CANCEL_REASONS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
          {error && (
            <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
              {error}
            </p>
          )}
        </div>
        <div className="flex flex-col-reverse gap-3 border-t px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
          <button type="button" className={secondaryButtonClass} onClick={() => dialogRef.current?.close()}>
            Keep order
          </button>
          <button type="submit" className={dangerButtonClass} disabled={busy}>
            {busy ? "Cancelling…" : "Cancel order"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
