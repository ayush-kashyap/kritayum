"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition, type FormEvent } from "react";
import { fieldErrorClass, hintClass, inputClass, labelClass, primaryButtonClass } from "@/app/components/forms/styles";
import { GENERIC_ERROR, sendJson } from "@/app/lib/api-client";
import { MAX_CANCELLATION_CHARGE } from "@/app/lib/order-rules";

// The shop's charge for cancelling an order paid online after it has shipped
export default function CancellationCharge({ charge }: { charge: number }) {
  const router = useRouter();
  const id = useId();
  const [value, setValue] = useState(String(charge));
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pending, startTransition] = useTransition();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaved(false);
    setError(null);
    if (!/^\d+$/.test(value) || Number(value) > MAX_CANCELLATION_CHARGE) {
      setFieldError(`Enter whole rupees, from 0 to ${MAX_CANCELLATION_CHARGE}`);
      document.getElementById(`${id}-charge`)?.focus();
      return;
    }
    setFieldError(null);
    setBusy(true);
    const { status, data } = await sendJson<{ settings: { cancellationCharge: number } }>("/api/admin/settings", "PATCH", {
      cancellationCharge: Number(value),
    });
    setBusy(false);
    if (status === 200 && data.settings) {
      setValue(String(data.settings.cancellationCharge));
      setSaved(true);
      startTransition(() => router.refresh());
      return;
    }
    if (data.fields?.cancellationCharge) setFieldError(data.fields.cancellationCharge);
    else setError(data.error ?? GENERIC_ERROR);
  }

  const working = busy || pending;
  const describedBy = [fieldError ? `${id}-error` : null, `${id}-hint`].filter(Boolean).join(" ");
  return (
    <form onSubmit={onSubmit} noValidate className="rounded-2xl border bg-card p-5 sm:p-6">
      <h2 className="text-lg font-bold text-brand">Cancellation charge</h2>
      <div className="mt-3 flex flex-wrap items-start gap-3">
        <div className="w-40">
          <label className={labelClass} htmlFor={`${id}-charge`}>
            Charge (₹)
          </label>
          <input
            id={`${id}-charge`}
            inputMode="numeric"
            className={inputClass}
            value={value}
            aria-invalid={Boolean(fieldError)}
            aria-describedby={describedBy}
            onChange={(event) => {
              setValue(event.target.value.replace(/\D/g, "").slice(0, 4));
              setFieldError(null);
              setSaved(false);
            }}
          />
        </div>
        <button type="submit" className={`${primaryButtonClass} mt-7`} disabled={working}>
          {working ? "Saving…" : "Save"}
        </button>
      </div>
      {fieldError && (
        <p id={`${id}-error`} className={fieldErrorClass}>
          {fieldError}
        </p>
      )}
      <p id={`${id}-hint`} className={hintClass}>
        Taken from the refund when a customer cancels an order paid online after it has shipped. Before that, cancelling is free;
        cash on delivery orders can&apos;t be cancelled once shipped. 0 makes it free.
      </p>
      <p role="status" className="mt-2 text-sm font-bold text-brand empty:hidden">
        {saved ? "Saved. It applies to cancellations from now on." : ""}
      </p>
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}
