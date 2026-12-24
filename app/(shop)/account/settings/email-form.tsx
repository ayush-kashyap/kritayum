"use client";

import { useRouter } from "next/navigation";
import { Mail } from "lucide-react";
import { useState, type FormEvent } from "react";
import { fieldErrorClass, inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from "@/app/components/forms/styles";
import SubmitButton from "@/app/components/forms/submit-button";
import { GENERIC_ERROR, sendJson } from "@/app/lib/api-client";
import { Section } from "../account-ui";
import VerifyCodeForm from "../verify-code-form";

type Step = "view" | "email" | "code";

// Changing the email takes a code sent to the new address, so a typo can't lock the customer
// out and nobody can move an account to an inbox they don't own
export default function EmailForm({ email: savedEmail }: { email: string }) {
  const router = useRouter();
  const [email, setEmail] = useState(savedEmail);
  const [step, setStep] = useState<Step>("view");
  const [newEmail, setNewEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [codeNotice, setCodeNotice] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(60);
  const [codesLeft, setCodesLeft] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const requestCode = () => sendJson("/api/account/email/code", "POST", { email: newEmail });

  async function onEmailSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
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
    setError(data.fields?.email ?? data.error ?? GENERIC_ERROR);
  }

  function cancel() {
    setStep("view");
    setNewEmail("");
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
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "new-email-error" : undefined}
            onChange={(event) => {
              setNewEmail(event.target.value);
              setError(null);
            }}
          />
          {error && (
            <p id="new-email-error" role="alert" className={fieldErrorClass}>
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
          verify={(code) => sendJson("/api/account/email", "PATCH", { email: newEmail, code })}
          onVerified={(data) => {
            const user = data.user as { email: string } | undefined;
            const confirmed = user?.email ?? newEmail.trim().toLowerCase();
            setEmail(confirmed);
            setNotice(`Done. You'll now sign in with ${confirmed}.`);
            setNewEmail("");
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
