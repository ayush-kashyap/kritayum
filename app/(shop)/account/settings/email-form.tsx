"use client";

import { useRouter } from "next/navigation";
import { Mail } from "lucide-react";
import { useState, type FormEvent } from "react";
import PasswordField from "@/app/components/forms/password-input";
import { fieldErrorClass, inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from "@/app/components/forms/styles";
import SubmitButton from "@/app/components/forms/submit-button";
import { GENERIC_ERROR, sendJson } from "@/app/lib/api-client";
import { Section } from "../account-ui";
import VerifyCodeForm from "../verify-code-form";

type Step = "view" | "email" | "code";
type Field = "email" | "currentPassword";

// Changing the email takes the current password and a code sent to the new address, so a typo can't
// lock the customer out and nobody can move an account to an inbox they don't own. Other devices are
// signed out, and the old address is told.
export default function EmailForm({ email: savedEmail }: { email: string }) {
  const router = useRouter();
  const [email, setEmail] = useState(savedEmail);
  const [step, setStep] = useState<Step>("view");
  const [newEmail, setNewEmail] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<Field, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [codeNotice, setCodeNotice] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(60);
  const [codesLeft, setCodesLeft] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const requestCode = () => sendJson("/api/account/email/code", "POST", { email: newEmail, currentPassword });

  async function onEmailSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!currentPassword) {
      setFieldErrors({ currentPassword: "Enter your current password" });
      return;
    }
    setBusy(true);
    setError(null);
    setFieldErrors({});
    const { status, data } = await requestCode();
    setBusy(false);
    // After a 429 "wait", go on to the code only when this address already has one that works
    if (status === 200 || (status === 429 && data.reason === "wait" && data.codeSent)) {
      setCodeNotice(status === 429 ? "We sent you a code a moment ago. Check your inbox." : null);
      setResendIn(status === 429 ? (data.retryAfterSeconds ?? 60) : Number(data.resendInSeconds) || 60);
      setCodesLeft(typeof data.codesLeft === "number" ? data.codesLeft : null);
      setStep("code");
      return;
    }
    if (data.fields) setFieldErrors(data.fields as Partial<Record<Field, string>>);
    else setError(data.error ?? GENERIC_ERROR);
  }

  function cancel() {
    setStep("view");
    setNewEmail("");
    setCurrentPassword("");
    setFieldErrors({});
    setError(null);
  }

  return (
    <Section
      icon={Mail}
      title="Email address"
      description="You sign in with this address and your password. Codes to confirm changes are sent here."
      headingId="email-address"
    >
      {step === "view" && (
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="min-w-0 text-lg font-bold wrap-break-word">{email}</p>
          <button
            type="button"
            className={secondaryButtonClass}
            onClick={() => {
              setNotice(null);
              setStep("email");
            }}
          >
            Change email
          </button>
          {notice && (
            <p role="status" className="w-full text-sm text-foreground/70">
              {notice}
            </p>
          )}
        </div>
      )}

      {step === "email" && (
        <form onSubmit={onEmailSubmit} noValidate>
          <p className="text-foreground/80">
            Your current email is <span className="font-bold wrap-break-word text-foreground">{email}</span>.
            We&apos;ll send a code to the new address to confirm it&apos;s yours.
          </p>
          <label className={`${labelClass} mt-5`} htmlFor="new-email">
            New email address
          </label>
          <input
            id="new-email"
            className={`${inputClass} max-w-md`}
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            autoFocus
            value={newEmail}
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={fieldErrors.email ? "new-email-error" : undefined}
            onChange={(event) => {
              setNewEmail(event.target.value);
              setFieldErrors((errors) => ({ ...errors, email: undefined }));
              setError(null);
            }}
          />
          {fieldErrors.email && (
            <p id="new-email-error" role="alert" className={fieldErrorClass}>
              {fieldErrors.email}
            </p>
          )}
          <input type="email" autoComplete="username" value={email} readOnly hidden />
          <PasswordField
            id="email-current-password"
            className="mt-5 max-w-md"
            label="Current password"
            kind="current"
            value={currentPassword}
            error={fieldErrors.currentPassword}
            onChange={(value) => {
              setCurrentPassword(value);
              setFieldErrors((errors) => ({ ...errors, currentPassword: undefined }));
              setError(null);
            }}
          />
          {error && (
            <p role="alert" className="mt-4 text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="mt-5 flex flex-wrap gap-3">
            <SubmitButton busy={busy} busyLabel="Sending code…" disabled={!newEmail.trim()} className={primaryButtonClass}>
              Send code
            </SubmitButton>
            <button type="button" className={secondaryButtonClass} disabled={busy} onClick={cancel}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {step === "code" && (
        <VerifyCodeForm
          id="email-code"
          sentTo={newEmail.trim()}
          notice={codeNotice}
          resendInSeconds={resendIn}
          codesLeft={codesLeft}
          resend={requestCode}
          verify={(code) => sendJson("/api/account/email", "PATCH", { email: newEmail, code, currentPassword })}
          onVerified={(data) => {
            const user = data.user as { email: string } | undefined;
            const confirmed = user?.email ?? newEmail.trim().toLowerCase();
            setEmail(confirmed);
            setNotice(`Done. You'll now sign in with ${confirmed}. Other devices have been signed out.`);
            setNewEmail("");
            setCurrentPassword("");
            setStep("view");
            router.refresh();
          }}
          onCancel={cancel}
          submitLabel="Confirm new email"
          busyLabel="Confirming…"
        />
      )}
    </Section>
  );
}
