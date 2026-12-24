"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import CodeInput, { CODE_LENGTH } from "@/app/components/forms/code-input";
import {
  dangerButtonClass,
  primaryButtonClass,
  secondaryButtonClass,
  textButtonClass,
} from "@/app/components/forms/styles";
import SubmitButton from "@/app/components/forms/submit-button";
import { GENERIC_ERROR, type ApiData } from "@/app/lib/api-client";

type ApiResult = { status: number; data: ApiData };

const RESEND_WAIT_SECONDS = 60;

// The step after a code is emailed: six boxes, a confirm button, resend and cancel.
// danger makes the button red and waits for a press, rather than checking the code
// as soon as the sixth digit is in, so nothing permanent happens by accident.
export default function VerifyCodeForm({
  id,
  sentTo,
  notice: firstNotice = null,
  resendInSeconds = RESEND_WAIT_SECONDS,
  codesLeft: firstCodesLeft = null,
  resend,
  verify,
  onVerified,
  onCancel,
  submitLabel,
  busyLabel,
  danger = false,
}: {
  id: string;
  sentTo: string;
  notice?: string | null;
  resendInSeconds?: number;
  // How many more codes the network can ask for in a row before it's blocked (lib/code-guard.ts)
  codesLeft?: number | null;
  resend: () => Promise<ApiResult>;
  verify: (code: string) => Promise<ApiResult>;
  onVerified: (data: ApiData) => void;
  onCancel: () => void;
  submitLabel: string;
  busyLabel: string;
  danger?: boolean;
}) {
  const [code, setCode] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(firstNotice);
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(resendInSeconds);
  const [codesLeft, setCodesLeft] = useState<number | null>(firstCodesLeft);
  const noMoreCodes = codesLeft === 0;
  const inputRef = useRef<HTMLInputElement>(null);
  const errorId = `${id}-error`;

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn((seconds) => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  function clearForRetry(message: string) {
    setCode("");
    setInvalid(true);
    setError(message);
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  async function check(codeToCheck: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    const { status, data } = await verify(codeToCheck);
    if (status === 200) {
      // Stays busy: the caller moves on from here
      onVerified(data);
      return;
    }
    setBusy(false);
    if (data.reason === "wrong-code" && data.triesLeft !== undefined) {
      clearForRetry(
        data.triesLeft > 0
          ? `That code isn't right. You have ${data.triesLeft} ${data.triesLeft === 1 ? "try" : "tries"} left.`
          : "That code isn't right, and it can't be used again. Send a new code.",
      );
      return;
    }
    if (data.reason === "expired-code") {
      clearForRetry("That code has expired or was already used. Send a new code to continue.");
      return;
    }
    // Too many wrong codes for this email today: the message says how long to wait
    if (data.reason === "too-many-tries" && data.error) {
      clearForRetry(data.error);
      return;
    }
    setError(data.error ?? GENERIC_ERROR);
  }

  async function sendAgain() {
    setBusy(true);
    setError(null);
    setNotice(null);
    const { status, data } = await resend();
    setBusy(false);
    if (status === 200) {
      setCode("");
      setInvalid(false);
      // Each resend waits twice as long as the one before
      setResendIn(Number(data.resendInSeconds) || RESEND_WAIT_SECONDS);
      setCodesLeft(typeof data.codesLeft === "number" ? data.codesLeft : null);
      setNotice("We sent a new code. Use the latest one.");
      requestAnimationFrame(() => inputRef.current?.focus());
      return;
    }
    if (status === 429 && data.retryAfterSeconds) setResendIn(data.retryAfterSeconds);
    if (status === 403 && data.reason === "blocked") setCodesLeft(0);
    setError(data.error ?? GENERIC_ERROR);
  }

  function changeCode(next: string) {
    const isNew = next !== code;
    setCode(next);
    if (isNew) {
      setInvalid(false);
      setError(null);
    }
    if (!danger && isNew && next.length === CODE_LENGTH && !busy) void check(next);
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (code.length === CODE_LENGTH) void check(code);
  }

  return (
    <form onSubmit={onSubmit}>
      <p className="text-foreground/80">
        Enter the 6-digit code we sent to <span className="font-bold wrap-break-word text-foreground">{sentTo}</span>.
        It expires in 10 minutes.
      </p>
      <div className="mt-5 max-w-sm">
        <CodeInput
          id={id}
          value={code}
          onChange={changeCode}
          invalid={invalid}
          readOnly={busy}
          inputRef={inputRef}
          describedBy={error ? errorId : undefined}
        />
      </div>
      {error && (
        <p id={errorId} role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="mt-3 text-sm text-foreground/70">
          {notice}
        </p>
      )}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <SubmitButton
          busy={busy}
          busyLabel={busyLabel}
          disabled={code.length !== CODE_LENGTH}
          className={danger ? dangerButtonClass : primaryButtonClass}
        >
          {submitLabel}
        </SubmitButton>
        <button type="button" className={secondaryButtonClass} disabled={busy} onClick={onCancel}>
          Cancel
        </button>
      </div>
      {noMoreCodes ? (
        <p className="mt-4 text-sm text-foreground/70">That was the last code we can send for now. Check your spam folder if it hasn&apos;t arrived.</p>
      ) : (
        <button
          type="button"
          className={`${textButtonClass} mt-4 text-sm`}
          disabled={busy || resendIn > 0}
          onClick={() => void sendAgain()}
        >
          {resendIn > 0 ? `Resend code in ${resendIn >= 120 ? `${Math.ceil(resendIn / 60)} min` : `${resendIn}s`}` : "Resend code"}
        </button>
      )}
    </form>
  );
}
