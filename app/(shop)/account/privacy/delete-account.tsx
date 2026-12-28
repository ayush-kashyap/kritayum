"use client";

import { TriangleAlert } from "lucide-react";
import { useState } from "react";
import { dangerButtonClass, secondaryButtonClass } from "@/app/components/forms/styles";
import SubmitButton from "@/app/components/forms/submit-button";
import { GENERIC_ERROR, sendJson } from "@/app/lib/api-client";
import { Section } from "../account-ui";
import VerifyCodeForm from "../verify-code-form";

type Step = "start" | "confirm" | "code";

const outlineDangerClass = `${secondaryButtonClass} border-destructive text-destructive hover:bg-destructive/5`;

// Deleting takes a code emailed to the account's address, so someone using a signed-in
// device can't delete the account without access to the inbox too. blocked says why it can't be
// deleted yet, like an order on its way, or is null; the server checks again.
export default function DeleteAccount({ email, blocked }: { email: string; blocked: string | null }) {
  const [step, setStep] = useState<Step>("start");
  const [error, setError] = useState<string | null>(null);
  const [codeNotice, setCodeNotice] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(60);
  const [codesLeft, setCodesLeft] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const requestCode = () => sendJson("/api/account/deletion-code", "POST");

  async function sendCode() {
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
    setError(data.error ?? GENERIC_ERROR);
  }

  function cancel() {
    setStep("start");
    setError(null);
  }

  return (
    <Section
      icon={TriangleAlert}
      tone="danger"
      title="Delete your account"
      description="This can't be undone."
      headingId="delete-account"
    >
      <p className="text-foreground/80">
        Deleting your account permanently removes your name, email address, personal details, saved addresses and
        custom-print designs, and signs you out on every device. Orders you&apos;ve placed, and the designs printed on
        them, aren&apos;t deleted. You can always create a new account later with the same email.
      </p>

      {blocked && step === "start" && (
        <p role="status" className="mt-5 text-sm font-bold text-foreground/80">
          {blocked}
        </p>
      )}

      {!blocked && step === "start" && (
        <button type="button" className={`${outlineDangerClass} mt-5`} onClick={() => setStep("confirm")}>
          Delete account
        </button>
      )}

      {step === "confirm" && (
        <div className="mt-5 rounded-xl border border-destructive/40 bg-destructive/5 p-4 sm:p-5">
          <p className="font-bold">Are you sure?</p>
          <p className="mt-1 text-foreground/80">
            To make sure it&apos;s you, we&apos;ll email a code to{" "}
            <span className="font-bold wrap-break-word text-foreground">{email}</span>.
          </p>
          {error && (
            <p role="alert" className="mt-3 text-sm text-destructive">
              {error}
            </p>
          )}
          <form
            className="mt-4 flex flex-wrap gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void sendCode();
            }}
          >
            <SubmitButton busy={busy} busyLabel="Sending code…" className={dangerButtonClass}>
              Email me a code
            </SubmitButton>
            <button type="button" className={secondaryButtonClass} disabled={busy} onClick={cancel}>
              Keep my account
            </button>
          </form>
        </div>
      )}

      {step === "code" && (
        <div className="mt-5 rounded-xl border border-destructive/40 bg-destructive/5 p-4 sm:p-5">
          <VerifyCodeForm
            id="delete-code"
            sentTo={email}
            notice={codeNotice}
            resendInSeconds={resendIn}
          codesLeft={codesLeft}
            resend={requestCode}
            verify={(code) => sendJson("/api/account", "DELETE", { code })}
            onVerified={() => {
              // A full page load, so the whole site shows the visitor as signed out
              window.location.replace("/");
            }}
            onCancel={cancel}
            submitLabel="Delete my account"
            busyLabel="Deleting…"
            danger
          />
        </div>
      )}
    </Section>
  );
}
