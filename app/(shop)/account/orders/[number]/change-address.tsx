"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent, type InputHTMLAttributes } from "react";
import { Lock, X } from "lucide-react";
import PhoneInput, { phoneForInput } from "@/app/components/forms/phone-input";
import { fieldErrorClass, hintClass, inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from "@/app/components/forms/styles";
import { GENERIC_ERROR, sendJson } from "@/app/lib/api-client";
import type { OrderView } from "@/app/lib/order-rules";

type Field = "fullName" | "phone" | "line1" | "line2" | "landmark";
type Values = Record<Field, string>;

// A saved address with the order's PIN code, to fill the form from
export type SameAreaAddress = { id: string; fullName: string; phone: string; line1: string; line2: string | null; landmark: string | null };

const valuesFrom = (address: Omit<SameAreaAddress, "id">): Values => ({
  fullName: address.fullName,
  phone: phoneForInput(address.phone),
  line1: address.line1,
  line2: address.line2 ?? "",
  landmark: address.landmark ?? "",
});

// "Change" on the order's delivery address, until it's packed: any address in the same PIN code.
// The PIN code, city and state are fixed, so a new address is typed in around them, or filled from
// a saved address with the same PIN code.
export default function ChangeAddress({ order, saved }: { order: OrderView; saved: SameAreaAddress[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="cursor-pointer text-sm font-bold text-brand underline underline-offset-4 hover:opacity-80"
        onClick={() => setOpen(true)}
      >
        Change<span className="sr-only"> the delivery address</span>
      </button>
      {open && <AddressDialog order={order} saved={saved} onClose={() => setOpen(false)} />}
    </>
  );
}

function AddressDialog({ order, saved, onClose }: { order: OrderView; saved: SameAreaAddress[]; onClose: () => void }) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [values, setValues] = useState<Values>(() => valuesFrom(order.address));
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<Field, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { city, state, pincode } = order.address;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    document.getElementById(`${id}-fullName`)?.focus();
  }, [id]);

  function update(field: Field, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setFieldErrors((errors) => ({ ...errors, [field]: undefined }));
  }

  function fillFrom(address: SameAreaAddress) {
    setValues(valuesFrom(address));
    setFieldErrors({});
    document.getElementById(`${id}-fullName`)?.focus();
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setFieldErrors({});
    const { status, data } = await sendJson(`/api/orders/${order.number}/address`, "PATCH", values);
    if (status === 200) {
      router.refresh();
      dialogRef.current?.close();
      return;
    }
    setBusy(false);
    if (data.fields) {
      setFieldErrors(data.fields as Partial<Record<Field, string>>);
      const first = (["fullName", "phone", "line1", "line2", "landmark"] as const).find((field) => data.fields?.[field]);
      if (first) document.getElementById(`${id}-${first}`)?.focus();
    }
    setError(data.error ?? GENERIC_ERROR);
    // Packed in the meantime: the page shows it can't change any more
    if (status === 409) router.refresh();
  }

  const describe = (field: Field) => (fieldErrors[field] ? `${id}-${field}-error` : undefined);
  const errorFor = (field: Field) =>
    fieldErrors[field] && (
      <p id={`${id}-${field}-error`} className={fieldErrorClass}>
        {fieldErrors[field]}
      </p>
    );
  const field = (name: Field, label: string, props: InputHTMLAttributes<HTMLInputElement> & { optional?: boolean; wide?: boolean } = {}) => {
    const { optional, wide, ...inputProps } = props;
    return (
      <div className={wide ? "sm:col-span-2" : undefined}>
        <label className={labelClass} htmlFor={`${id}-${name}`}>
          {label} {optional && <span className="font-normal text-muted-foreground">(optional)</span>}
        </label>
        <input
          id={`${id}-${name}`}
          className={inputClass}
          value={values[name]}
          aria-invalid={Boolean(fieldErrors[name])}
          aria-describedby={describe(name)}
          onChange={(event) => update(name, event.target.value)}
          {...inputProps}
        />
        {errorFor(name)}
      </div>
    );
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={`${id}-title`}
      onClose={onClose}
      className="m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-2xl overflow-y-auto overscroll-contain rounded-2xl border bg-background p-0 text-foreground shadow-xl backdrop:bg-black/50"
    >
      <form onSubmit={onSubmit} noValidate>
        <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b bg-background px-5 py-4 sm:px-7">
          <h2 id={`${id}-title`} className="text-xl font-bold text-brand">
            Change delivery address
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

        <div className="space-y-6 px-5 py-6 sm:px-7">
          <div className="flex gap-3 rounded-xl bg-card p-4">
            <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm">
              <span className="font-bold">
                {city}, {state} {pincode}
              </span>
              <span className="block text-muted-foreground">
                The PIN code can&apos;t change after ordering, so the new address must be in {pincode}.
              </span>
            </p>
          </div>

          {saved.length > 0 && (
            <div>
              <p className={labelClass}>Your saved addresses in {pincode}</p>
              <ul className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {saved.map((address) => (
                  <li key={address.id}>
                    <button
                      type="button"
                      className="h-full w-full cursor-pointer rounded-xl border p-3 text-left text-sm hover:border-primary hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      onClick={() => fillFrom(address)}
                    >
                      <span className="block font-bold wrap-break-word">{address.fullName}</span>
                      <span className="block text-muted-foreground wrap-break-word">
                        {[address.line1, address.line2].filter(Boolean).join(", ")}
                      </span>
                      <span className="mt-1 block font-bold text-brand">Use this address</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            {field("fullName", "Full name", { autoComplete: "name", maxLength: 100 })}
            <div>
              <label className={labelClass} htmlFor={`${id}-phone`}>
                Mobile number
              </label>
              <PhoneInput
                id={`${id}-phone`}
                value={values.phone}
                onChange={(value) => update("phone", value)}
                invalid={Boolean(fieldErrors.phone)}
                describedBy={fieldErrors.phone ? `${id}-phone-error` : `${id}-phone-hint`}
              />
              {fieldErrors.phone ? (
                errorFor("phone")
              ) : (
                <p id={`${id}-phone-hint`} className={hintClass}>
                  For the delivery partner to call
                </p>
              )}
            </div>
            {field("line1", "Flat, house no., building, street", { autoComplete: "address-line1", maxLength: 200, wide: true })}
            {field("line2", "Area, colony or locality", { autoComplete: "address-line2", maxLength: 200, wide: true, optional: true })}
            {field("landmark", "Landmark", { maxLength: 100, optional: true, placeholder: "Near the City Mall" })}
          </div>

          {error && (
            <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
              {error}
            </p>
          )}
        </div>

        <div className="sticky bottom-0 flex flex-col-reverse gap-3 border-t bg-background px-5 py-4 sm:flex-row sm:justify-end sm:px-7">
          <button type="button" className={secondaryButtonClass} onClick={() => dialogRef.current?.close()}>
            Cancel
          </button>
          <button type="submit" className={primaryButtonClass} disabled={busy}>
            {busy ? "Saving…" : "Deliver here"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
