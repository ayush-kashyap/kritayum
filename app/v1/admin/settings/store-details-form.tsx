"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2, CircleCheck, CircleDashed, ExternalLink, FileText, Truck } from "lucide-react";
import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import { Section } from "@/app/(shop)/account/account-ui";
import { fieldErrorClass, hintClass, inputClass, labelClass, primaryButtonClass } from "@/app/components/forms/styles";
import SubmitButton from "@/app/components/forms/submit-button";
import { GENERIC_ERROR, sendJson } from "@/app/lib/api-client";
import { formatRupees } from "@/app/lib/cart-rules";
import { SUPPORT_EMAIL } from "@/app/lib/site";
import {
  STORE_DAY_FIELDS,
  STORE_TEXT_FIELDS,
  STORE_TEXT_MAX,
  storeDetailsProblems,
  tidyStoreText,
  type StoreDetails,
} from "@/app/lib/store-details";

type Field = keyof StoreDetails;
type Values = Record<Field, string>;

// Top to bottom, for focusing the first field with a problem
const FIELDS: Field[] = [
  "legalName",
  "address",
  "gstin",
  "phone",
  "grievanceOfficer",
  "grievanceDesignation",
  "grievanceEmail",
  "dispatchDays",
  "deliveryDaysMin",
  "deliveryDaysMax",
  "refundDays",
];

const toValues = (details: StoreDetails): Values =>
  Object.fromEntries(FIELDS.map((field) => [field, details[field] === null ? "" : String(details[field])])) as Values;

function toDetails(values: Values): StoreDetails {
  const details = {} as StoreDetails;
  for (const field of STORE_TEXT_FIELDS) details[field] = tidyStoreText(field, values[field]);
  for (const field of STORE_DAY_FIELDS) details[field] = values[field] === "" ? null : Number(values[field]);
  return details;
}

// Which policy pages use which details, for the "Where it shows" card
const PAGES: { href: string; title: string; needs: { field: Field; label: string }[] }[] = [
  {
    href: "/policies/contact",
    title: "Contact us",
    needs: [
      { field: "legalName", label: "business name" },
      { field: "address", label: "address" },
      { field: "phone", label: "phone" },
      { field: "grievanceOfficer", label: "grievance officer" },
      { field: "grievanceDesignation", label: "officer's designation" },
      { field: "grievanceEmail", label: "grievance email" },
    ],
  },
  { href: "/policies/shipping", title: "Shipping", needs: [{ field: "dispatchDays", label: "shipping time" }, { field: "deliveryDaysMin", label: "delivery time" }] },
  { href: "/policies/returns", title: "Cancellations, returns and refunds", needs: [{ field: "refundDays", label: "refund time" }] },
  { href: "/policies/terms", title: "Terms of use", needs: [{ field: "legalName", label: "business name" }, { field: "address", label: "address" }] },
  { href: "/policies/privacy", title: "Privacy policy", needs: [{ field: "legalName", label: "business name" }] },
];

// The shop's own details, which the policy pages state
// canOpenOrders: whether the role can open the Orders page, where the cancellation charge is set
export default function StoreDetailsForm({
  details,
  cancellationCharge,
  canOpenOrders,
}: {
  details: StoreDetails;
  cancellationCharge: number;
  canOpenOrders: boolean;
}) {
  const router = useRouter();
  const [saved, setSaved] = useState(() => toValues(details));
  const [values, setValues] = useState(saved);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<Field, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [, startTransition] = useTransition();

  const changed = FIELDS.some((field) => values[field] !== saved[field]);

  function update(field: Field, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => ({ ...current, [field]: undefined, ...(field.startsWith("deliveryDays") ? { deliveryDaysMin: undefined, deliveryDaysMax: undefined } : {}) }));
    setNotice(null);
    setError(null);
  }

  function showProblems(fields: Partial<Record<Field, string>>) {
    setFieldErrors(fields);
    setError("Check the highlighted details.");
    const first = FIELDS.find((field) => fields[field]);
    if (first) document.getElementById(`store-${first}`)?.focus();
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);
    setError(null);
    const body = toDetails(values);
    const problems = storeDetailsProblems(body);
    if (Object.keys(problems).length > 0) return showProblems(problems);
    setBusy(true);
    const { status, data } = await sendJson<{ settings: StoreDetails }>("/api/admin/settings", "PATCH", body);
    setBusy(false);
    if (status === 200 && data.settings) {
      const next = toValues(data.settings);
      setSaved(next);
      setValues(next);
      setFieldErrors({});
      setNotice("Saved.");
      startTransition(() => router.refresh());
      return;
    }
    if (data.fields) return showProblems(data.fields as Partial<Record<Field, string>>);
    setError(data.error ?? GENERIC_ERROR);
  }

  const describe = (field: Field, hint: boolean) =>
    [fieldErrors[field] ? `store-${field}-error` : null, hint ? `store-${field}-hint` : null].filter(Boolean).join(" ") || undefined;

  const errorFor = (field: Field) =>
    fieldErrors[field] && (
      <p id={`store-${field}-error`} className={fieldErrorClass}>
        {fieldErrors[field]}
      </p>
    );

  const textField = (field: (typeof STORE_TEXT_FIELDS)[number], label: string, hint: ReactNode | null, extra: { placeholder?: string; multiline?: boolean; upper?: boolean } = {}) => (
    <div>
      <label className={labelClass} htmlFor={`store-${field}`}>
        {label}
      </label>
      {extra.multiline ? (
        <textarea
          id={`store-${field}`}
          rows={3}
          maxLength={STORE_TEXT_MAX[field]}
          className={`${inputClass} h-auto min-h-24 py-3 leading-relaxed`}
          placeholder={extra.placeholder}
          value={values[field]}
          aria-invalid={Boolean(fieldErrors[field])}
          aria-describedby={describe(field, hint !== null)}
          onChange={(event) => update(field, event.target.value)}
        />
      ) : (
        <input
          id={`store-${field}`}
          maxLength={STORE_TEXT_MAX[field] + 5}
          className={`${inputClass}${extra.upper ? " font-mono uppercase" : ""}`}
          placeholder={extra.placeholder}
          value={values[field]}
          aria-invalid={Boolean(fieldErrors[field])}
          aria-describedby={describe(field, hint !== null)}
          autoComplete="off"
          spellCheck={extra.upper ? false : undefined}
          onChange={(event) => update(field, event.target.value)}
        />
      )}
      {hint !== null && (
        <p id={`store-${field}-hint`} className={hintClass}>
          {hint}
        </p>
      )}
      {errorFor(field)}
    </div>
  );

  const dayInput = (field: (typeof STORE_DAY_FIELDS)[number], label: string, hidden = false) => (
    <div className="w-24">
      <label className={hidden ? "sr-only" : labelClass} htmlFor={`store-${field}`}>
        {label}
      </label>
      <input
        id={`store-${field}`}
        inputMode="numeric"
        className={`${inputClass} text-center`}
        value={values[field]}
        aria-invalid={Boolean(fieldErrors[field])}
        aria-describedby={describe(field, false)}
        onChange={(event) => update(field, event.target.value.replace(/\D/g, "").slice(0, 2))}
      />
    </div>
  );

  const filled = (field: Field) => saved[field].trim() !== "";

  return (
    <form onSubmit={onSubmit} noValidate className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
      <div className="space-y-6">
        <Section icon={Building2} title="Business details" headingId="store-business-heading">
          <div className="space-y-5">
            {textField("legalName", "Business name", "The registered name.", { placeholder: "Kritayum Clothing Private Limited" })}
            {textField("address", "Registered address", null, { multiline: true, placeholder: "Street\nCity, State PIN code" })}
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              {textField("gstin", "GST number (GSTIN)", "Leave empty if not registered.", { placeholder: "27AAPFU0939F1ZV", upper: true })}
              {textField("phone", "Customer care phone", null, { placeholder: "+91 98765 43210" })}
            </div>
            {textField("grievanceOfficer", "Grievance officer", null, { placeholder: "Full name" })}
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              {textField("grievanceDesignation", "Officer's designation", null, { placeholder: "Director" })}
              {textField(
                "grievanceEmail",
                "Grievance email",
                <>
                  Empty shows <span className="font-bold">{SUPPORT_EMAIL}</span> on Contact us.
                </>,
              )}
            </div>
          </div>
        </Section>

        <Section icon={Truck} title="Shipping and refunds" headingId="store-times-heading" description="Leave a box empty to leave it out.">
          <div className="space-y-6">
            <fieldset>
              <legend className={labelClass}>Orders ship within</legend>
              <div className="flex items-center gap-3">
                {dayInput("dispatchDays", "Days to ship", true)}
                <span className="mt-1.5 text-muted-foreground">days of being placed</span>
              </div>
              {errorFor("dispatchDays")}
            </fieldset>
            <fieldset>
              <legend className={labelClass}>Delivery takes</legend>
              <div className="flex flex-wrap items-center gap-3">
                {dayInput("deliveryDaysMin", "Fewest days for delivery", true)}
                <span className="mt-1.5 text-muted-foreground">to</span>
                {dayInput("deliveryDaysMax", "Most days for delivery", true)}
                <span className="mt-1.5 text-muted-foreground">days after shipping</span>
              </div>
              {errorFor("deliveryDaysMin")}
              {errorFor("deliveryDaysMax")}
            </fieldset>
            <fieldset>
              <legend className={labelClass}>Refunds are paid within</legend>
              <div className="flex items-center gap-3">
                {dayInput("refundDays", "Days to pay a refund", true)}
                <span className="mt-1.5 text-muted-foreground">days of a cancellation or a returned item arriving</span>
              </div>
              {errorFor("refundDays")}
            </fieldset>
          </div>
        </Section>
      </div>

      {/* Stays in view while the form scrolls; on a short screen it scrolls by itself, so nothing in it is ever out of reach */}
      <div className="space-y-6 lg:sticky lg:top-below-header lg:max-h-[calc(100dvh-var(--header-height,0px)-3rem)] lg:overflow-y-auto lg:overscroll-contain">
        <section aria-labelledby="store-save" className="rounded-2xl border bg-card p-5">
          <h2 id="store-save" className="sr-only">
            Save
          </h2>
          <SubmitButton busy={busy} busyLabel="Saving…" disabled={!changed} className={`${primaryButtonClass} w-full`}>
            Save changes
          </SubmitButton>
          {error && (
            <p role="alert" className="mt-3 text-sm text-destructive">
              {error}
            </p>
          )}
          <p role="status" className="mt-3 text-sm font-bold text-brand empty:hidden">
            {notice ?? ""}
          </p>
          {changed && !busy && <p className={`${hintClass} mt-3`}>Unsaved changes.</p>}
        </section>

        <section aria-labelledby="store-pages" className="rounded-2xl border bg-card p-5">
          <h2 id="store-pages" className="flex items-center gap-2 text-sm font-bold tracking-wider text-muted-foreground uppercase">
            <FileText className="size-4" aria-hidden="true" />
            Where it shows
          </h2>
          <ul className="mt-3 space-y-3">
            {PAGES.map((page) => {
              const missing = page.needs.filter(({ field }) => !filled(field)).map(({ label }) => label);
              return (
                <li key={page.href} className="flex items-start gap-2.5">
                  {missing.length === 0 ? (
                    <CircleCheck className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
                  ) : (
                    <CircleDashed className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  )}
                  <div className="min-w-0 text-sm">
                    <Link href={page.href} target="_blank" className="inline-flex items-center gap-1 font-bold text-brand underline-offset-4 hover:underline">
                      {page.title}
                      <ExternalLink className="size-3.5" aria-hidden="true" />
                      <span className="sr-only">(opens in a new tab)</span>
                    </Link>
                    <p className="text-muted-foreground">{missing.length === 0 ? "Has everything" : `Leaves out: ${missing.join(", ")}`}</p>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className={`${hintClass} mt-4 border-t pt-4`}>
            The cancellation charge ({formatRupees(cancellationCharge)}) is on the{" "}
            {canOpenOrders ? (
              <Link href="/v1/admin/orders" className="font-bold text-brand underline underline-offset-4">
                Orders
              </Link>
            ) : (
              "Orders"
            )}{" "}
            page.
          </p>
        </section>
      </div>
    </form>
  );
}
