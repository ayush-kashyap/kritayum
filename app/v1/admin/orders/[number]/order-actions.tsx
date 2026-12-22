"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition, type FormEvent } from "react";
import { X } from "lucide-react";
import Select from "@/app/components/forms/select";
import { dangerButtonClass, hintClass, labelClass, primaryButtonClass, secondaryButtonClass } from "@/app/components/forms/styles";
import { GENERIC_ERROR, sendJson } from "@/app/lib/api-client";
import { formatRupees } from "@/app/lib/cart-rules";
import { ORDER_STATUS_NAMES, ORDER_STEPS, type OrderStep, type PaymentMethod } from "@/app/lib/order-rules";

const REASON_MAX = 300;

function useRefreshing() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return { pending, refresh: () => startTransition(() => router.refresh()) };
}

// "Shipped, Out for delivery and Delivered"
const listOf = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

// What moving an order back from one step to an earlier one changes, for the admin to confirm
function moveBackEffects(from: OrderStep, to: OrderStep) {
  const fromIndex = ORDER_STEPS.indexOf(from);
  const toIndex = ORDER_STEPS.indexOf(to);
  const cleared = ORDER_STEPS.slice(toIndex + 1, fromIndex + 1).map((step) => ORDER_STATUS_NAMES[step]);
  return [
    `The ${cleared.length === 1 ? "date" : "dates"} for ${listOf(cleared)} ${cleared.length === 1 ? "is" : "are"} cleared.`,
    from === "delivered" ? "The customer can't ask for a return or replacement until it's delivered again." : null,
    fromIndex >= ORDER_STEPS.indexOf("shipped") && toIndex < ORDER_STEPS.indexOf("shipped") ? "The customer can cancel it again, for free." : null,
    to === "placed" ? "The customer can change the delivery address again." : null,
  ].filter((effect): effect is string => effect !== null);
}

// Moves the order to another step. Forwards saves at once; back to an earlier step asks first, so a
// slip in the list doesn't undo progress.
export function StatusControl({ number, status }: { number: string; status: OrderStep }) {
  const id = useId();
  const { pending, refresh } = useRefreshing();
  const [to, setTo] = useState<OrderStep>(status);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const goingBack = ORDER_STEPS.indexOf(to) < ORDER_STEPS.indexOf(status);

  // true when it saved
  async function save() {
    setBusy(true);
    setError(null);
    const { status: code, data } = await sendJson(`/api/admin/orders/${number}`, "PATCH", { from: status, to });
    setBusy(false);
    if (code === 200) {
      refresh();
      return true;
    }
    setError(data.error ?? GENERIC_ERROR);
    if (code === 409) refresh();
    return false;
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (to === status) return;
    if (goingBack) setConfirming(true);
    else void save();
  }

  const working = busy || pending;
  return (
    <form onSubmit={onSubmit} className="mt-5 border-t pt-5">
      <label className={labelClass} htmlFor={`${id}-to`}>
        Move to
      </label>
      <div className="mt-1.5 flex flex-wrap gap-3">
        <div className="min-w-48 flex-1">
          <Select
            id={`${id}-to`}
            value={to}
            aria-describedby={`${id}-hint`}
            onChange={(event) => {
              setTo(event.target.value as OrderStep);
              setError(null);
            }}
          >
            {ORDER_STEPS.map((step) => (
              <option key={step} value={step}>
                {ORDER_STATUS_NAMES[step]}
                {step === status ? " (now)" : ""}
              </option>
            ))}
          </Select>
        </div>
        <button type="submit" className={primaryButtonClass} disabled={working || to === status}>
          {working ? "Saving…" : goingBack ? "Move back…" : "Save status"}
        </button>
      </div>
      <p id={`${id}-hint`} className={hintClass}>
        Steps passed on the way get today&apos;s date. Moving back asks first, then clears the later steps. Once packed, the
        customer can&apos;t change the address; once delivered, they can ask for a return.
      </p>
      {error && !confirming && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
      {confirming && (
        <MoveBackDialog
          number={number}
          from={status}
          to={to}
          working={working}
          error={error}
          onConfirm={save}
          onClose={() => {
            setConfirming(false);
            setError(null);
          }}
        />
      )}
    </form>
  );
}

// Asks before an order goes back to an earlier step, saying what that undoes
function MoveBackDialog({ number, from, to, working, error, onConfirm, onClose }: {
  number: string;
  from: OrderStep;
  to: OrderStep;
  working: boolean;
  error: string | null;
  onConfirm: () => Promise<boolean>;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const keepRef = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    // The safe choice has focus, so Enter by habit doesn't move it back
    keepRef.current?.focus();
  }, []);

  async function confirm() {
    if (await onConfirm()) dialogRef.current?.close();
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-text`}
      onClose={onClose}
      className="m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-lg overflow-y-auto overscroll-contain rounded-2xl border bg-background p-0 text-foreground shadow-xl backdrop:bg-black/50"
    >
      <div className="flex items-center justify-between gap-4 border-b px-5 py-4 sm:px-6">
        <h2 id={`${id}-title`} className="text-xl font-bold text-brand">
          Move it back to {ORDER_STATUS_NAMES[to]}?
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
      <div id={`${id}-text`} className="space-y-3 px-5 py-5 sm:px-6">
        <p>
          Order {number} is at <span className="font-bold">{ORDER_STATUS_NAMES[from]}</span> now. Moving it back to{" "}
          <span className="font-bold">{ORDER_STATUS_NAMES[to]}</span>:
        </p>
        <ul className="list-disc space-y-1 pl-5 text-foreground/80">
          {moveBackEffects(from, to).map((effect) => (
            <li key={effect}>{effect}</li>
          ))}
        </ul>
        {error && (
          <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
      <div className="flex flex-col-reverse gap-3 border-t px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
        <button ref={keepRef} type="button" className={secondaryButtonClass} onClick={() => dialogRef.current?.close()}>
          Keep it at {ORDER_STATUS_NAMES[from]}
        </button>
        <button type="button" className={dangerButtonClass} disabled={working} onClick={() => void confirm()}>
          {working ? "Moving…" : `Move back to ${ORDER_STATUS_NAMES[to]}`}
        </button>
      </div>
    </dialog>
  );
}

// The shop cancels the order, with a reason the customer sees
export function ShopCancel({ number, status, paymentMethod, total }: {
  number: string;
  status: OrderStep;
  paymentMethod: PaymentMethod;
  total: number;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="cursor-pointer text-sm font-bold text-destructive underline underline-offset-4 hover:opacity-80"
        onClick={() => setOpen(true)}
      >
        Cancel this order
      </button>
      {open && <CancelDialog number={number} status={status} paymentMethod={paymentMethod} total={total} onClose={() => setOpen(false)} />}
    </>
  );
}

function CancelDialog({ number, status, paymentMethod, total, onClose }: {
  number: string;
  status: OrderStep;
  paymentMethod: PaymentMethod;
  total: number;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const id = useId();
  const { pending, refresh } = useRefreshing();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const { status: code, data } = await sendJson(`/api/admin/orders/${number}/cancel`, "POST", { from: status, reason: reason.trim() });
    setBusy(false);
    if (code === 200) {
      refresh();
      dialogRef.current?.close();
      return;
    }
    setError(data.error ?? GENERIC_ERROR);
    if (code === 409) refresh();
  }

  const working = busy || pending;
  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={`${id}-title`}
      onClose={onClose}
      className="m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-lg overflow-y-auto overscroll-contain rounded-2xl border bg-background p-0 text-foreground shadow-xl backdrop:bg-black/50"
    >
      <form onSubmit={onSubmit}>
        <div className="flex items-center justify-between gap-4 border-b px-5 py-4 sm:px-6">
          <h2 id={`${id}-title`} className="text-xl font-bold text-brand">
            Cancel order {number}?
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
        <div className="space-y-4 px-5 py-5 sm:px-6">
          <p className="text-foreground/80">
            {paymentMethod === "online"
              ? `No charge to the customer. The full ${formatRupees(total)} is marked as a refund due, for you to pay back and then mark refunded.`
              : "No charge to the customer. Nothing was paid, so there's nothing to refund."}{" "}
            This can&apos;t be undone.
          </p>
          <div>
            <label className={labelClass} htmlFor={`${id}-reason`}>
              Reason <span className="font-normal text-muted-foreground">(optional, the customer sees it)</span>
            </label>
            <textarea
              id={`${id}-reason`}
              rows={3}
              maxLength={REASON_MAX}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Out of stock in this size"
              className="mt-1.5 w-full rounded-xl border border-primary/50 bg-transparent px-4 py-3 text-base text-foreground placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-ring/60 focus:outline-none"
            />
          </div>
          {error && (
            <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
              {error}
            </p>
          )}
        </div>
        <div className="flex flex-col-reverse gap-3 border-t px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
          <button type="button" className={secondaryButtonClass} onClick={() => dialogRef.current?.close()}>
            Keep the order
          </button>
          <button type="submit" className={dangerButtonClass} disabled={working}>
            {working ? "Cancelling…" : "Cancel order"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

// Notes that the refund was paid back, after asking once more
export function MarkRefunded({ number, amount }: { number: string; amount: number }) {
  const { pending, refresh } = useRefreshing();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    setError(null);
    const { status, data } = await sendJson(`/api/admin/orders/${number}/refund`, "POST");
    setBusy(false);
    if (status === 200) return refresh();
    setError(data.error ?? GENERIC_ERROR);
    if (status === 409) refresh();
  }

  const working = busy || pending;
  return (
    <div className="mt-4">
      {confirming ? (
        <div className="rounded-xl border p-4">
          <p className="text-sm">Have you sent {formatRupees(amount)} back to the customer?</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={`${primaryButtonClass} h-10 px-4 text-sm`} disabled={working} onClick={() => void confirm()}>
              {working ? "Saving…" : "Yes, mark refunded"}
            </button>
            <button type="button" className={`${secondaryButtonClass} h-10 px-4 text-sm`} onClick={() => setConfirming(false)}>
              Not yet
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className={`${secondaryButtonClass} h-10 w-full px-4 text-sm`} onClick={() => setConfirming(true)}>
          Mark refunded
        </button>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
