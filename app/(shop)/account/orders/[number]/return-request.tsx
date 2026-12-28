"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ArrowLeftRight, X } from "lucide-react";
import Select from "@/app/components/forms/select";
import {
  fieldErrorClass,
  hintClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/app/components/forms/styles";
import { sendJson } from "@/app/lib/api-client";
import {
  formatOrderDate,
  REQUEST_DETAILS_MAX,
  REQUEST_REASONS,
  requestTitle,
  type OrderItemView,
  type OrderRequestView,
  type RequestKind,
  type RequestReason,
} from "@/app/lib/order-rules";
import { formatRupees } from "@/app/lib/cart-rules";
import { returnSummary } from "@/app/lib/product-view";

const GENERIC_ERROR = "Something went wrong. Try again in a moment.";

type Field = "kind" | "quantity" | "newSize" | "reason" | "details";

const KIND_CHOICES: Record<RequestKind, { title: string; text: string }> = {
  return: { title: "Return it", text: "Send it back for your money." },
  replace: { title: "Replace it", text: "Get a new piece, in this size or another." },
};

const pieces = (count: number) => `${count} ${count === 1 ? "piece" : "pieces"}`;

// A request already made for this item, and where it is
function RequestStatus({ request }: { request: OrderRequestView }) {
  const facts = [
    `Asked for on ${formatOrderDate(request.requestedAt)}`,
    pieces(request.quantity),
    request.kind === "replace" && request.newSize ? `Size ${request.newSize}` : null,
    REQUEST_REASONS[request.reason],
  ].filter(Boolean);
  return (
    // A status, so a screen reader reads it out when it replaces the button
    <div role="status" className="mt-3 rounded-xl bg-primary/10 px-4 py-3 text-sm">
      <p className="font-bold text-brand">{requestTitle(request.kind, request.status)}</p>
      <p className="mt-0.5 text-foreground/80">{facts.join(" · ")}</p>
      {request.note && <p className="mt-1 whitespace-pre-line">{request.note}</p>}
      {request.refund && (
        <p className="mt-1 font-bold">
          {request.refund.status === "refunded" ? "Refunded" : "Refund on its way"}: {formatRupees(request.refund.amount)}
        </p>
      )}
      {(request.status === "requested" || request.status === "approved") && (
        <p className="mt-0.5 text-muted-foreground">We&apos;ll be in touch by email about what happens next.</p>
      )}
    </div>
  );
}

// Under an item of a delivered order: the button to ask for a return or replacement while its
// policy's days last, or the request already made. Nothing before delivery.
export default function ReturnRequest({ orderNumber, item, delivered }: { orderNumber: string; item: OrderItemView; delivered: boolean }) {
  const [open, setOpen] = useState(false);
  // Shown at once when the request is sent, while the page catches up
  const [sent, setSent] = useState<OrderRequestView | null>(null);
  const request = item.request ?? sent;
  if (request) return <RequestStatus request={request} />;
  if (!delivered || !item.returns) return null;

  if (item.returns.policy === "none") {
    return <p className="mt-2 text-sm text-muted-foreground">This product can&apos;t be returned or exchanged.</p>;
  }
  const kinds = item.requestKinds;
  if (kinds.length === 0) {
    return item.returnUntil ? (
      <p className="mt-2 text-sm text-muted-foreground">Returns and replacements closed on {formatOrderDate(item.returnUntil)}.</p>
    ) : null;
  }

  const policy = returnSummary(item.returns);
  return (
    <>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          type="button"
          className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-primary/50 px-4 text-sm font-bold text-brand hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          onClick={() => setOpen(true)}
        >
          <ArrowLeftRight className="size-4" aria-hidden="true" />
          {kinds.length === 2 ? "Return or replace" : "Replace"}
          <span className="sr-only"> {item.name}, size {item.size}</span>
        </button>
        <span className="text-sm text-muted-foreground">
          {policy.text}
          {item.returnUntil && <> Ask by {formatOrderDate(item.returnUntil)}.</>}
        </span>
      </div>
      {open && (
        <RequestDialog
          orderNumber={orderNumber}
          item={item}
          kinds={kinds}
          onClose={() => setOpen(false)}
          onSent={(made) => {
            setSent(made);
            setOpen(false);
          }}
        />
      )}
    </>
  );
}

// The form, in a window over the page. A native <dialog>, so focus stays inside it and Escape closes it.
function RequestDialog({ orderNumber, item, kinds, onClose, onSent }: {
  orderNumber: string;
  item: OrderItemView;
  kinds: RequestKind[];
  onClose: () => void;
  onSent: (request: OrderRequestView) => void;
}) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [kind, setKind] = useState<RequestKind | "">(kinds.length === 1 ? kinds[0] : "");
  const [quantity, setQuantity] = useState(1);
  const [newSize, setNewSize] = useState(item.replacementSizes.includes(item.size) ? item.size : "");
  const [reason, setReason] = useState<RequestReason | "">("");
  const [details, setDetails] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<Field, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const fieldId = (field: Field) => `${id}-${field}`;
  const clear = (field: Field) => setFieldErrors((errors) => ({ ...errors, [field]: undefined }));
  const describe = (field: Field, hint?: boolean) =>
    [fieldErrors[field] ? `${fieldId(field)}-error` : null, hint ? `${fieldId(field)}-hint` : null].filter(Boolean).join(" ") || undefined;
  const errorFor = (field: Field) =>
    fieldErrors[field] && (
      <p id={`${fieldId(field)}-error`} className={fieldErrorClass}>
        {fieldErrors[field]}
      </p>
    );

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Checked here first, so the customer hears at once what's missing
    const missing: Partial<Record<Field, string>> = {};
    if (!kind) missing.kind = "Choose a return or a replacement";
    if (kind === "replace" && !newSize) missing.newSize = "Choose the size you want";
    if (!reason) missing.reason = "Choose a reason";
    if (reason === "other" && !details.trim()) missing.details = "Tell us what's wrong";
    if (Object.keys(missing).length > 0) {
      setFieldErrors(missing);
      setError(null);
      const first = (["kind", "newSize", "reason", "details"] as const).find((field) => missing[field]);
      if (first) document.getElementById(fieldId(first))?.focus();
      return;
    }

    setBusy(true);
    setError(null);
    setFieldErrors({});
    const { status, data } = await sendJson<{ request: OrderRequestView }>(`/api/orders/${orderNumber}/requests`, "POST", {
      productId: item.productId,
      size: item.size,
      design: item.design?.id ?? null,
      kind,
      quantity,
      reason,
      details: details.trim(),
      newSize: kind === "replace" ? newSize : null,
    });
    setBusy(false);
    if (status === 201 && data.request) {
      onSent(data.request);
      router.refresh();
      return;
    }
    // Its state changed since the page loaded: the page shows how it is now
    if (status === 409) router.refresh();
    if (data.fields) setFieldErrors(data.fields as Partial<Record<Field, string>>);
    setError(data.error ?? GENERIC_ERROR);
  }

  const policy = item.returns ? returnSummary(item.returns) : null;
  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={`${id}-title`}
      onClose={onClose}
      className="m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-lg overflow-y-auto overscroll-contain rounded-2xl border bg-background p-0 text-foreground shadow-xl backdrop:bg-black/50"
    >
      <form onSubmit={onSubmit} noValidate>
        <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b bg-background px-5 py-4 sm:px-6">
          <h2 id={`${id}-title`} className="text-xl font-bold text-brand">
            {kinds.length === 2 ? "Return or replace" : "Replace"}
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
          <div className="rounded-xl bg-card p-4">
            <p className="font-bold wrap-break-word">{item.name}</p>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {[item.colour, `Size ${item.size}`, `Qty ${item.quantity}`, item.design && "Printed with your design"].filter(Boolean).join(" · ")}
            </p>
            {policy && (
              <p className="mt-2 text-sm text-foreground/80">
                {policy.text}
                {item.returns?.note && <> Conditions: {item.returns.note}</>}
              </p>
            )}
          </div>

          {kinds.length === 2 ? (
            <fieldset aria-describedby={describe("kind")}>
              <legend className={labelClass}>What would you like?</legend>
              <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {kinds.map((choice, index) => (
                  <label
                    key={choice}
                    className="flex cursor-pointer items-start gap-3 rounded-xl border p-4 has-checked:border-primary has-checked:bg-primary/5"
                  >
                    <input
                      type="radio"
                      name={`${id}-kind`}
                      id={index === 0 ? fieldId("kind") : undefined}
                      className="mt-1 size-4 accent-primary"
                      checked={kind === choice}
                      onChange={() => {
                        setKind(choice);
                        clear("kind");
                      }}
                    />
                    <span>
                      <span className="block font-bold">{KIND_CHOICES[choice].title}</span>
                      <span className="mt-0.5 block text-sm text-muted-foreground">{KIND_CHOICES[choice].text}</span>
                    </span>
                  </label>
                ))}
              </div>
              {errorFor("kind")}
            </fieldset>
          ) : (
            <p className="text-sm text-foreground/80">This product can be replaced, but not returned for your money.</p>
          )}

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            {item.quantity > 1 && (
              <div>
                <label className={labelClass} htmlFor={fieldId("quantity")}>
                  How many
                </label>
                <Select
                  id={fieldId("quantity")}
                  value={quantity}
                  aria-invalid={Boolean(fieldErrors.quantity)}
                  aria-describedby={describe("quantity")}
                  onChange={(event) => {
                    setQuantity(Number(event.target.value));
                    clear("quantity");
                  }}
                >
                  {Array.from({ length: item.quantity }, (_, index) => index + 1).map((count) => (
                    <option key={count} value={count}>
                      {pieces(count)}
                    </option>
                  ))}
                </Select>
                {errorFor("quantity")}
              </div>
            )}
            {kind === "replace" && (
              <div>
                <label className={labelClass} htmlFor={fieldId("newSize")}>
                  Size you&apos;d like
                </label>
                <Select
                  id={fieldId("newSize")}
                  value={newSize}
                  aria-invalid={Boolean(fieldErrors.newSize)}
                  aria-describedby={describe("newSize")}
                  onChange={(event) => {
                    setNewSize(event.target.value);
                    clear("newSize");
                  }}
                >
                  {!newSize && (
                    <option value="" disabled>
                      Choose a size
                    </option>
                  )}
                  {item.replacementSizes.map((size) => (
                    <option key={size} value={size}>
                      {size === item.size ? `${size} (the same size)` : size}
                    </option>
                  ))}
                </Select>
                {errorFor("newSize")}
              </div>
            )}
          </div>

          <div>
            <label className={labelClass} htmlFor={fieldId("reason")}>
              Reason
            </label>
            <Select
              id={fieldId("reason")}
              value={reason}
              aria-invalid={Boolean(fieldErrors.reason)}
              aria-describedby={describe("reason")}
              onChange={(event) => {
                setReason(event.target.value as RequestReason);
                clear("reason");
                clear("details");
              }}
            >
              <option value="" disabled>
                Choose a reason
              </option>
              {Object.entries(REQUEST_REASONS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
            {errorFor("reason")}
          </div>

          <div>
            <label className={labelClass} htmlFor={fieldId("details")}>
              Tell us more{" "}
              {reason !== "other" && <span className="font-normal text-muted-foreground">(optional)</span>}
            </label>
            <textarea
              id={fieldId("details")}
              rows={3}
              maxLength={REQUEST_DETAILS_MAX}
              value={details}
              aria-invalid={Boolean(fieldErrors.details)}
              aria-describedby={describe("details", true)}
              onChange={(event) => {
                setDetails(event.target.value);
                clear("details");
              }}
              className="mt-1.5 w-full rounded-xl border border-primary/50 bg-transparent px-4 py-3 text-base text-foreground placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-ring/60 focus:outline-none aria-invalid:border-destructive"
            />
            <p id={`${fieldId("details")}-hint`} className={hintClass}>
              Like what&apos;s wrong with it, or what you expected.
            </p>
            {errorFor("details")}
          </div>

          {error && (
            <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
              {error}
            </p>
          )}
        </div>

        <div className="sticky bottom-0 flex flex-col-reverse gap-3 border-t bg-background px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
          <button type="button" className={secondaryButtonClass} onClick={() => dialogRef.current?.close()}>
            Cancel
          </button>
          <button type="submit" className={primaryButtonClass} disabled={busy}>
            {busy ? "Sending…" : "Send request"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
