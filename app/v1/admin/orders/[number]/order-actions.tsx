"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition, type FormEvent } from "react";
import { X } from "lucide-react";
import Select from "@/app/components/forms/select";
import {
  dangerButtonClass,
  fieldErrorClass,
  hintClass,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/app/components/forms/styles";
import { GENERIC_ERROR, sendJson } from "@/app/lib/api-client";
import { formatRupees } from "@/app/lib/cart-rules";
import {
  ORDER_STATUS_NAMES,
  ORDER_STEPS,
  REQUEST_NOTE_MAX,
  type OrderStep,
  type PaymentMethod,
  type RequestKind,
  type RequestStatus,
} from "@/app/lib/order-rules";
import { readShipmentInput, SHIPMENT_MAX, type Shipment } from "@/app/lib/shipment";
import ShipmentDetails from "@/app/(shop)/account/orders/shipment-details";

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
    `Clears the ${cleared.length === 1 ? "date" : "dates"} for ${listOf(cleared)}.`,
    from === "delivered" ? "No returns or replacements until delivered again." : null,
    fromIndex >= ORDER_STEPS.indexOf("shipped") && toIndex < ORDER_STEPS.indexOf("shipped") ? "Customer can cancel again for free." : null,
    to === "placed" ? "Customer can change the address again." : null,
  ].filter((effect): effect is string => effect !== null);
}

type CourierDraft = Record<keyof Shipment, string>;
type CourierErrors = Partial<Record<keyof Shipment, string>>;

const COURIER_FIELDS: { key: keyof Shipment; label: string; placeholder: string; inputMode?: "url" }[] = [
  { key: "courier", label: "Courier", placeholder: "Delhivery" },
  { key: "trackingNumber", label: "Tracking number", placeholder: "AWB 1234567890" },
  { key: "trackingUrl", label: "Tracking link", placeholder: "https://…", inputMode: "url" },
];

const courierDraft = (shipment: Shipment | null): CourierDraft => ({
  courier: shipment?.courier ?? "",
  trackingNumber: shipment?.trackingNumber ?? "",
  trackingUrl: shipment?.trackingUrl ?? "",
});

// Checks the courier details here first, with the server's rules; focuses the first one that's wrong
function checkCourier(draft: CourierDraft, idPrefix: string): { shipment: Shipment } | { fields: CourierErrors } {
  const read = readShipmentInput(draft);
  if ("fields" in read) focusFirst(read.fields, idPrefix);
  return read;
}

function focusFirst(fields: CourierErrors, idPrefix: string) {
  const first = COURIER_FIELDS.find(({ key }) => fields[key]);
  if (first) document.getElementById(`${idPrefix}-${first.key}`)?.focus();
}

// The courier, tracking number and tracking link, each optional
function CourierFields({ idPrefix, draft, errors, onChange }: {
  idPrefix: string;
  draft: CourierDraft;
  errors: CourierErrors;
  onChange: (key: keyof Shipment, value: string) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
      {COURIER_FIELDS.map(({ key, label, placeholder, inputMode }) => (
        <div key={key} className={key === "trackingUrl" ? "sm:col-span-2" : undefined}>
          <label className={labelClass} htmlFor={`${idPrefix}-${key}`}>
            {label}
          </label>
          <input
            id={`${idPrefix}-${key}`}
            className={`${inputClass} h-11`}
            value={draft[key]}
            maxLength={SHIPMENT_MAX[key]}
            placeholder={placeholder}
            inputMode={inputMode}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={Boolean(errors[key])}
            aria-describedby={errors[key] ? `${idPrefix}-${key}-error` : undefined}
            onChange={(event) => onChange(key, event.target.value)}
          />
          {errors[key] && (
            <p id={`${idPrefix}-${key}-error`} className={fieldErrorClass}>
              {errors[key]}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

const SHIPPED_INDEX = ORDER_STEPS.indexOf("shipped");

// Moves the order to another step. Forwards saves at once; back to an earlier step asks first, so a
// slip in the list doesn't undo progress. Shipping it asks for the courier details too.
export function StatusControl({ number, status, shipment }: { number: string; status: OrderStep; shipment: Shipment | null }) {
  const id = useId();
  const { pending, refresh } = useRefreshing();
  const [to, setTo] = useState<OrderStep>(status);
  const [confirming, setConfirming] = useState(false);
  // Delivered emails the customer and starts their return window, so it's asked once more
  const [confirmingDelivered, setConfirmingDelivered] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [courier, setCourier] = useState<CourierDraft>(() => courierDraft(shipment));
  const [courierErrors, setCourierErrors] = useState<CourierErrors>({});
  const goingBack = ORDER_STEPS.indexOf(to) < ORDER_STEPS.indexOf(status);
  // Leaving the shop now: the courier details go with it
  const shipping = ORDER_STEPS.indexOf(status) < SHIPPED_INDEX && ORDER_STEPS.indexOf(to) >= SHIPPED_INDEX;
  const emailed = !goingBack && to !== status && (to === "shipped" || to === "out-for-delivery" || to === "delivered");

  // true when it saved
  async function save() {
    let sent: Shipment | undefined;
    if (shipping) {
      const read = checkCourier(courier, `${id}-courier`);
      if ("fields" in read) {
        setCourierErrors(read.fields);
        return false;
      }
      sent = read.shipment;
    }
    setBusy(true);
    setError(null);
    setCourierErrors({});
    const { status: code, data } = await sendJson(`/api/admin/orders/${number}`, "PATCH", { from: status, to, ...(sent ? { shipment: sent } : {}) });
    setBusy(false);
    if (code === 200) {
      refresh();
      return true;
    }
    if (data.fields) {
      setCourierErrors(data.fields);
      focusFirst(data.fields, `${id}-courier`);
    } else setError(data.error ?? GENERIC_ERROR);
    if (code === 409) refresh();
    return false;
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (to === status) return;
    if (goingBack) setConfirming(true);
    else if (to === "delivered" && !confirmingDelivered) setConfirmingDelivered(true);
    else void save().then((saved) => saved && setConfirmingDelivered(false));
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
            onChange={(event) => {
              setTo(event.target.value as OrderStep);
              setError(null);
              setConfirmingDelivered(false);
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
          {working ? "Saving…" : goingBack ? "Move back…" : confirmingDelivered ? "Yes, delivered" : "Save status"}
        </button>
      </div>
      {shipping && (
        <fieldset className="mt-4 rounded-xl border border-primary/30 p-4">
          <legend className="px-1 text-sm font-bold">Courier details</legend>
          <p className={`${hintClass} mt-0 mb-3`}>Optional.</p>
          <CourierFields
            idPrefix={`${id}-courier`}
            draft={courier}
            errors={courierErrors}
            onChange={(key, value) => {
              setCourier((draft) => ({ ...draft, [key]: value }));
              setCourierErrors((errors) => ({ ...errors, [key]: undefined }));
            }}
          />
        </fieldset>
      )}
      {emailed && (
        <p role={confirmingDelivered ? "alert" : undefined} className="mt-3 text-sm font-bold text-brand">
          {confirmingDelivered ? "Delivered? The customer gets an email and their return window starts." : "The customer gets an email."}
        </p>
      )}
      {error && !confirming && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
      {confirming && (
        <MoveBackDialog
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
function MoveBackDialog({ from, to, working, error, onConfirm, onClose }: {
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
            {paymentMethod === "online" ? `${formatRupees(total)} becomes a refund due. ` : ""}This can&apos;t be undone.
          </p>
          <div>
            <label className={labelClass} htmlFor={`${id}-reason`}>
              Reason <span className="font-normal text-muted-foreground">(optional, shown to the customer)</span>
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

// Pays a cancelled order's refund, after asking once more
export function MarkRefunded({ number, amount, online }: { number: string; amount: number; online: boolean }) {
  return <PayRefund amount={amount} online={online} send={(via) => sendJson(`/api/admin/orders/${number}/refund`, "POST", { via })} />;
}

// Paying a refund: through Razorpay for an order paid online, or noted as sent some other way
function PayRefund({ amount, online, send }: { amount: number; online: boolean; send: (via: "razorpay" | "manual") => ReturnType<typeof sendJson> }) {
  const { pending, refresh } = useRefreshing();
  const [confirming, setConfirming] = useState<"razorpay" | "manual" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm(via: "razorpay" | "manual") {
    setBusy(true);
    setError(null);
    const { status, data } = await send(via);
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
          <p className="text-sm">
            {confirming === "razorpay"
              ? `Send ${formatRupees(amount)} back through Razorpay?`
              : `Have you sent ${formatRupees(amount)} back to the customer?`}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={`${primaryButtonClass} h-10 px-4 text-sm`} disabled={working} onClick={() => void confirm(confirming)}>
              {working ? "Saving…" : confirming === "razorpay" ? "Yes, refund" : "Yes, mark refunded"}
            </button>
            <button type="button" className={`${secondaryButtonClass} h-10 px-4 text-sm`} onClick={() => setConfirming(null)}>
              Not yet
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {online && (
            <button type="button" className={`${primaryButtonClass} h-10 w-full px-4 text-sm`} onClick={() => setConfirming("razorpay")}>
              Refund through Razorpay
            </button>
          )}
          <button type="button" className={`${secondaryButtonClass} h-10 w-full px-4 text-sm`} onClick={() => setConfirming("manual")}>
            {online ? "Sent another way" : "Mark refunded"}
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

type RequestMove = "approve" | "decline" | "complete";

// A return or replacement request's next steps: approve or decline it, then complete it once the
// piece is back (a return, with its refund) or the new one is sent. The customer is emailed each time.
export function RequestActions({ number, item, kind, status, refundCap, refundDue, online }: {
  number: string;
  item: { productId: string; size: string; design: string | null };
  kind: RequestKind;
  status: RequestStatus;
  // The most a return can refund, in rupees
  refundCap: number;
  // A completed return's refund still to pay, in rupees
  refundDue: number | null;
  online: boolean;
}) {
  const id = useId();
  const { pending, refresh } = useRefreshing();
  const [move, setMove] = useState<RequestMove | null>(null);
  const [note, setNote] = useState("");
  const [refund, setRefund] = useState(String(refundCap));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = (body: object) => sendJson(`/api/admin/orders/${number}/requests`, "POST", { ...item, ...body });

  if (refundDue !== null) {
    return <PayRefund amount={refundDue} online={online} send={(via) => send({ action: "refund", via })} />;
  }
  if (status === "declined" || status === "completed") return null;

  const refunding = move === "complete" && kind === "return";
  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!move) return;
    const amount = Number(refund);
    if (refunding && (!Number.isInteger(amount) || amount < 0 || amount > refundCap)) {
      setError(`Enter 0 to ${formatRupees(refundCap)}.`);
      return;
    }
    setBusy(true);
    setError(null);
    const { status: code, data } = await send({ action: move, note: note.trim(), ...(refunding ? { refund: amount } : {}) });
    setBusy(false);
    if (code === 200) {
      setMove(null);
      return refresh();
    }
    setError(data.error ?? GENERIC_ERROR);
    if (code === 409) refresh();
  }

  const working = busy || pending;
  const doneLabel = kind === "return" ? "Mark returned" : "Mark replacement sent";
  const moveLabels: Record<RequestMove, string> = { approve: "Approve", decline: "Decline", complete: doneLabel };
  if (!move) {
    return (
      <div className="mt-3 flex flex-wrap gap-2">
        {status === "requested" ? (
          <button type="button" className={`${primaryButtonClass} h-9 px-3 text-sm`} onClick={() => setMove("approve")}>
            Approve
          </button>
        ) : (
          <button type="button" className={`${primaryButtonClass} h-9 px-3 text-sm`} onClick={() => setMove("complete")}>
            {doneLabel}
          </button>
        )}
        <button type="button" className={`${secondaryButtonClass} h-9 px-3 text-sm`} onClick={() => setMove("decline")}>
          Decline
        </button>
      </div>
    );
  }
  return (
    <form onSubmit={onSubmit} className="mt-3 rounded-xl border bg-card p-4">
      <p className="font-bold">{moveLabels[move]}</p>
      {refunding && (
        <div className="mt-3">
          <label className={labelClass} htmlFor={`${id}-refund`}>
            Refund (₹)
          </label>
          <input
            id={`${id}-refund`}
            className={inputClass}
            inputMode="numeric"
            value={refund}
            onChange={(event) => setRefund(event.target.value.replace(/\D/g, ""))}
            aria-describedby={`${id}-refund-hint`}
          />
          <p id={`${id}-refund-hint`} className={hintClass}>
            Up to {formatRupees(refundCap)}.
          </p>
        </div>
      )}
      <div className="mt-3">
        <label className={labelClass} htmlFor={`${id}-note`}>
          Note for the customer <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        <textarea
          id={`${id}-note`}
          className={`${inputClass} h-auto min-h-20 py-3`}
          maxLength={REQUEST_NOTE_MAX}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </div>
      <p className="mt-2 text-sm font-bold text-brand">The customer gets an email.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="submit" className={`${move === "decline" ? dangerButtonClass : primaryButtonClass} h-10 px-4 text-sm`} disabled={working}>
          {working ? "Saving…" : moveLabels[move]}
        </button>
        <button
          type="button"
          className={`${secondaryButtonClass} h-10 px-4 text-sm`}
          onClick={() => {
            setMove(null);
            setError(null);
          }}
        >
          Cancel
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}

// A cancelled order's parcel coming back from the courier: noting it's here puts its pieces back in stock
export function ParcelReceived({ number }: { number: string }) {
  const { pending, refresh } = useRefreshing();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function receive() {
    setBusy(true);
    setError(null);
    const { status, data } = await sendJson(`/api/admin/orders/${number}/parcel`, "POST");
    setBusy(false);
    if (status === 200) return refresh();
    setError(data.error ?? GENERIC_ERROR);
    if (status === 409) refresh();
  }

  return (
    <div className="mt-5 rounded-xl border border-primary/30 p-4">
      <p className="font-bold">Parcel on its way back</p>
      <p className="mt-0.5 text-sm text-muted-foreground">Its stock returns when you receive it.</p>
      <button type="button" className={`${primaryButtonClass} mt-3 h-10 px-4 text-sm`} disabled={busy || pending} onClick={() => void receive()}>
        {busy || pending ? "Saving…" : "Parcel received"}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

// Asks Razorpay whether an unpaid order was paid after all, for a customer who says money left their account
export function CheckPayment({ number }: { number: string }) {
  const { pending, refresh } = useRefreshing();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  async function check() {
    setBusy(true);
    setMessage(null);
    const { status, data } = await sendJson<{ status: "paid" | "unpaid" }>(`/api/admin/orders/${number}/payment`, "POST");
    setBusy(false);
    if (status === 200 && data.status === "paid") return refresh();
    if (status === 200) setMessage({ text: "Not paid.", error: false });
    else setMessage({ text: data.error ?? GENERIC_ERROR, error: true });
    if (status === 409) refresh();
  }

  return (
    <div>
      <button type="button" className={`${primaryButtonClass} h-10 px-4 text-sm`} disabled={busy || pending} onClick={() => void check()}>
        {busy || pending ? "Checking…" : "Check with Razorpay"}
      </button>
      {message && (
        <p role={message.error ? "alert" : "status"} className={`mt-2 text-sm ${message.error ? "text-destructive" : "font-bold"}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}

// The order's courier details: shown, and changed in place. Once it's on its way, the customer can
// be emailed the new details.
export function ShipmentEditor({ number, status, shipment }: { number: string; status: OrderStep; shipment: Shipment | null }) {
  const id = useId();
  const { pending, refresh } = useRefreshing();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<CourierDraft>(() => courierDraft(shipment));
  const [errors, setErrors] = useState<CourierErrors>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onTheWay = status === "shipped" || status === "out-for-delivery";
  const [notify, setNotify] = useState(true);
  const editButtonRef = useRef<HTMLButtonElement>(null);

  function close() {
    setEditing(false);
    setErrors({});
    setError(null);
    // Back to the button that opened it
    requestAnimationFrame(() => editButtonRef.current?.focus());
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const read = checkCourier(draft, `${id}-edit`);
    if ("fields" in read) return setErrors(read.fields);
    setBusy(true);
    setError(null);
    const { status: code, data } = await sendJson(`/api/admin/orders/${number}/shipment`, "PATCH", { ...read.shipment, notify: onTheWay && notify });
    setBusy(false);
    if (code === 200) {
      refresh();
      return close();
    }
    if (data.fields) {
      setErrors(data.fields);
      focusFirst(data.fields, `${id}-edit`);
    } else setError(data.error ?? GENERIC_ERROR);
    if (code === 409) refresh();
  }

  const working = busy || pending;
  if (!editing) {
    return (
      <div className="mt-5 border-t pt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h3 className="font-bold">Courier details</h3>
          <button
            ref={editButtonRef}
            type="button"
            className="cursor-pointer text-sm font-bold text-brand underline underline-offset-4 hover:opacity-80"
            onClick={() => {
              setDraft(courierDraft(shipment));
              setNotify(true);
              setEditing(true);
              requestAnimationFrame(() => document.getElementById(`${id}-edit-courier`)?.focus());
            }}
          >
            {shipment ? "Change" : "Add"}
            <span className="sr-only"> courier details</span>
          </button>
        </div>
        {shipment ? (
          <ShipmentDetails shipment={shipment} delivered={status === "delivered"} className="mt-3" />
        ) : (
          <p className={hintClass}>None yet.</p>
        )}
      </div>
    );
  }
  return (
    <form onSubmit={onSubmit} className="mt-5 border-t pt-5" noValidate>
      <h3 className="mb-3 font-bold">Courier details</h3>
      <CourierFields
        idPrefix={`${id}-edit`}
        draft={draft}
        errors={errors}
        onChange={(key, value) => {
          setDraft((current) => ({ ...current, [key]: value }));
          setErrors((current) => ({ ...current, [key]: undefined }));
        }}
      />
      {onTheWay && (
        <label className="mt-4 flex cursor-pointer items-start gap-3 text-sm">
          <input
            type="checkbox"
            checked={notify}
            onChange={(event) => setNotify(event.target.checked)}
            className="mt-0.5 size-4 shrink-0 cursor-pointer accent-primary"
          />
          <span>Email the customer these details</span>
        </label>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="submit" className={`${primaryButtonClass} h-10 px-4 text-sm`} disabled={working}>
          {working ? "Saving…" : "Save courier details"}
        </button>
        <button type="button" className={`${secondaryButtonClass} h-10 px-4 text-sm`} onClick={close}>
          Cancel
        </button>
      </div>
    </form>
  );
}
