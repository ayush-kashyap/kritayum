"use client";

import { useRouter } from "next/navigation";
import { UserRound } from "lucide-react";
import { useState, type FormEvent } from "react";
import GenderField, { type Gender } from "@/app/components/forms/gender-field";
import DateInput from "@/app/components/forms/date-input";
import PhoneInput, { phoneForInput } from "@/app/components/forms/phone-input";
import { fieldErrorClass, hintClass, inputClass, labelClass, primaryButtonClass } from "@/app/components/forms/styles";
import SubmitButton from "@/app/components/forms/submit-button";
import { GENERIC_ERROR, sendJson, today } from "@/app/lib/api-client";
import { Section } from "../account-ui";
import type { Account } from "../load-account";

type Values = { name: string; phone: string; gender: Gender | ""; dob: string };
type Field = keyof Values;

function valuesFrom(account: Pick<Account, "name" | "phone" | "gender" | "dob">): Values {
  return { name: account.name, phone: phoneForInput(account.phone), gender: account.gender as Gender, dob: account.dob };
}

export default function ProfileForm({ account }: { account: Pick<Account, "name" | "phone" | "gender" | "dob"> }) {
  const router = useRouter();
  const [saved, setSaved] = useState(() => valuesFrom(account));
  const [values, setValues] = useState(saved);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<Field, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const changed = (Object.keys(values) as Field[]).some((field) => values[field] !== saved[field]);

  function update<F extends Field>(field: F, value: Values[F]) {
    setValues((current) => ({ ...current, [field]: value }));
    setFieldErrors((errors) => ({ ...errors, [field]: undefined }));
    setNotice(null);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    setFieldErrors({});
    const { status, data } = await sendJson<{ user: Account }>("/api/account/profile", "PATCH", values);
    setBusy(false);
    if (status === 200 && data.user) {
      const next = valuesFrom(data.user);
      setSaved(next);
      setValues(next);
      setNotice("Your details are saved.");
      // Updates the name shown in the header menu
      router.refresh();
      return;
    }
    if (data.fields) setFieldErrors(data.fields);
    setError(data.fields ? "Check the highlighted details." : (data.error ?? GENERIC_ERROR));
  }

  const describe = (field: Field, hint?: string) =>
    [fieldErrors[field] ? `profile-${field}-error` : null, hint].filter(Boolean).join(" ") || undefined;

  return (
    <Section
      icon={UserRound}
      title="Personal details"
      description="Your name appears on your account and in emails we send you."
      headingId="personal-details"
    >
      <form onSubmit={onSubmit} noValidate className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className={labelClass} htmlFor="profile-name">
            Full name
          </label>
          <input
            id="profile-name"
            className={inputClass}
            autoComplete="name"
            maxLength={100}
            value={values.name}
            aria-invalid={Boolean(fieldErrors.name)}
            aria-describedby={describe("name")}
            onChange={(event) => update("name", event.target.value)}
          />
          {fieldErrors.name && (
            <p id="profile-name-error" className={fieldErrorClass}>
              {fieldErrors.name}
            </p>
          )}
        </div>

        <div>
          <label className={labelClass} htmlFor="profile-phone">
            Mobile number <span className="font-normal text-muted-foreground">(optional)</span>
          </label>
          <PhoneInput
            id="profile-phone"
            value={values.phone}
            invalid={Boolean(fieldErrors.phone)}
            describedBy={describe("phone")}
            onChange={(value) => update("phone", value)}
          />
          {fieldErrors.phone && (
            <p id="profile-phone-error" className={fieldErrorClass}>
              {fieldErrors.phone}
            </p>
          )}
        </div>

        <div>
          <label className={labelClass} htmlFor="profile-dob">
            Date of birth
          </label>
          <DateInput
            id="profile-dob"
            className={inputClass}
            autoComplete="bday"
            min="1900-01-01"
            max={today()}
            value={values.dob}
            aria-invalid={Boolean(fieldErrors.dob)}
            aria-describedby={describe("dob")}
            onChange={(event) => update("dob", event.target.value)}
          />
          {fieldErrors.dob && (
            <p id="profile-dob-error" className={fieldErrorClass}>
              {fieldErrors.dob}
            </p>
          )}
        </div>

        <div className="sm:col-span-2">
          <GenderField
            idPrefix="profile"
            value={values.gender}
            error={fieldErrors.gender}
            onChange={(value) => update("gender", value)}
          />
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 sm:col-span-2">
          <SubmitButton busy={busy} busyLabel="Saving…" disabled={!changed} className={primaryButtonClass}>
            Save changes
          </SubmitButton>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className={`${hintClass} mt-0`}>
              {notice}
            </p>
          )}
        </div>
      </form>
    </Section>
  );
}
