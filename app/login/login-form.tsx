"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import CodeInput, { CODE_LENGTH } from "@/app/components/forms/code-input";
import DateInput from "@/app/components/forms/date-input";
import GenderField, { type Gender } from "@/app/components/forms/gender-field";
import {
  fieldErrorClass,
  inputClass,
  labelClass,
  primaryButtonClass,
  textButtonClass,
} from "@/app/components/forms/styles";
import SubmitButton from "@/app/components/forms/submit-button";
import { GENERIC_ERROR, sendJson, today } from "@/app/lib/api-client";

type Step = "email" | "code" | "profile";
type ProfileField = "name" | "gender" | "dob";

const RESEND_WAIT_SECONDS = 60;
const submitClass = `${primaryButtonClass} mt-6 w-full`;

const postJson = (url: string, body: object) => sendJson<{ user: { name: string; email: string } }>(url, "POST", body);

function StepHeading({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="text-center">
      <h1 className="text-2xl font-bold text-balance sm:text-3xl">{title}</h1>
      <p className="mt-2 text-balance text-foreground/70">{children}</p>
    </div>
  );
}

// returnPath is where the customer goes once signed in: the page they came from, or the home page
export default function LoginForm({ returnPath }: { returnPath: string }) {
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [codeInvalid, setCodeInvalid] = useState(false);
  const [name, setName] = useState("");
  const [gender, setGender] = useState<Gender | "">("");
  const [dob, setDob] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<ProfileField, string>>>({});
  const [busy, setBusy] = useState(false);
  // Signed in and on the way to returnPath: the form stays busy until the page changes
  const [leaving, setLeaving] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const codeInputRef = useRef<HTMLInputElement>(null);
  const working = busy || leaving;

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn((seconds) => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  function clearFieldError(field: ProfileField) {
    setFieldErrors((errors) => ({ ...errors, [field]: undefined }));
  }

  function startOver() {
    setStep("email");
    setCode("");
    setCodeInvalid(false);
    setError(null);
    setNotice(null);
    setFieldErrors({});
  }

  // Empties the boxes after a wrong or expired code and puts the cursor back, ready to type again
  function resetCode() {
    setCode("");
    setCodeInvalid(true);
    requestAnimationFrame(() => codeInputRef.current?.focus());
  }

  async function requestCode(isResend: boolean) {
    setBusy(true);
    setError(null);
    setNotice(null);
    const { status, data } = await postJson("/api/auth/request-code", { email });
    setBusy(false);

    if (status === 200) {
      setStep("code");
      setCode("");
      setCodeInvalid(false);
      setResendIn(RESEND_WAIT_SECONDS);
      if (isResend) setNotice("We sent a new code. Use the latest one.");
      return;
    }
    if (status === 429 && data.reason === "wait") {
      // A code went out moments ago, so the customer can enter that one
      setStep("code");
      setResendIn(data.retryAfterSeconds ?? RESEND_WAIT_SECONDS);
      if (!isResend) setNotice("We sent you a code a moment ago. Check your inbox.");
      return;
    }
    setError(data.error ?? GENERIC_ERROR);
  }

  async function verifyCode(withProfile: boolean, codeToCheck = code) {
    setBusy(true);
    setError(null);
    setNotice(null);
    setFieldErrors({});
    const body = withProfile
      ? { email, code: codeToCheck, name, gender, dob }
      : { email, code: codeToCheck };
    const { status, data } = await postJson("/api/auth/verify-code", body);
    setBusy(false);

    if (data.status === "needs-profile") {
      setStep("profile");
      return;
    }
    if ((status === 200 || status === 201) && data.user) {
      setLeaving(true);
      // A full page load, so every part of the site shows the customer as signed in
      window.location.replace(returnPath);
      return;
    }
    if (data.reason === "invalid-details" && data.fields) {
      setFieldErrors(data.fields);
      return;
    }
    if (data.reason === "expired-code") {
      setStep("code");
      resetCode();
      setError("That code has expired or was already used. Send a new code to continue.");
      return;
    }
    if (data.reason === "wrong-code" && data.triesLeft !== undefined) {
      resetCode();
      setError(
        data.triesLeft > 0
          ? `That code isn't right. You have ${data.triesLeft} ${data.triesLeft === 1 ? "try" : "tries"} left.`
          : "That code isn't right, and it can't be used again. Send a new code.",
      );
      return;
    }
    setError(data.error ?? GENERIC_ERROR);
  }

  function changeCode(next: string) {
    const isNew = next !== code;
    setCode(next);
    if (isNew) {
      setCodeInvalid(false);
      setError(null);
    }
    // Checks the code as soon as the last digit is in, so there's nothing else to press
    if (isNew && next.length === CODE_LENGTH && !working) void verifyCode(false, next);
  }

  function onEmailSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void requestCode(false);
  }

  function onCodeSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (code.length === CODE_LENGTH) void verifyCode(false);
  }

  function onProfileSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void verifyCode(true);
  }

  const messages = (
    <>
      {error && (
        <p id="login-error" role="alert" className="mt-4 text-center text-sm text-destructive">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="mt-4 text-center text-sm text-foreground/70">
          {notice}
        </p>
      )}
    </>
  );

  return (
    <div className="w-full text-foreground">
      {step === "email" && (
        <form onSubmit={onEmailSubmit}>
          <StepHeading title="Sign in or sign up">
            We&apos;ll email you a 6-digit code. No password needed.
          </StepHeading>
          <label className={`${labelClass} mt-8`} htmlFor="login-email">
            Email address
          </label>
          <input
            id="login-email"
            className={inputClass}
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            required
            autoFocus
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          {messages}
          <SubmitButton busy={busy} busyLabel="Sending code…" className={submitClass}>
            Send code
          </SubmitButton>
        </form>
      )}

      {step === "code" && (
        <form onSubmit={onCodeSubmit}>
          <StepHeading title="Check your email">
            Enter the 6-digit code we sent to
            <span className="block font-bold wrap-break-word text-foreground">{email.trim()}</span>
          </StepHeading>
          <div className="mt-8">
            <CodeInput
              id="login-code"
              value={code}
              onChange={changeCode}
              invalid={codeInvalid}
              readOnly={working}
              inputRef={codeInputRef}
              describedBy={error ? "login-error" : undefined}
            />
          </div>
          {messages}
          <SubmitButton
            busy={working}
            busyLabel={leaving ? "Signing you in…" : "Checking…"}
            disabled={code.length !== CODE_LENGTH}
            className={submitClass}
          >
            Continue
          </SubmitButton>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
            <button
              type="button"
              className={textButtonClass}
              disabled={working || resendIn > 0}
              onClick={() => void requestCode(true)}
            >
              {resendIn > 0 ? `Resend code in ${resendIn}s` : "Resend code"}
            </button>
            <button type="button" className={textButtonClass} disabled={working} onClick={startOver}>
              Use a different email
            </button>
          </div>
        </form>
      )}

      {step === "profile" && (
        <form onSubmit={onProfileSubmit} noValidate>
          <StepHeading title="Create your account">
            Your email is confirmed. Add a few details to finish.
          </StepHeading>

          <label className={`${labelClass} mt-8`} htmlFor="profile-name">
            Full name
          </label>
          <input
            id="profile-name"
            className={inputClass}
            autoComplete="name"
            autoFocus
            maxLength={100}
            value={name}
            aria-invalid={Boolean(fieldErrors.name)}
            aria-describedby={fieldErrors.name ? "profile-name-error" : undefined}
            onChange={(event) => {
              setName(event.target.value);
              clearFieldError("name");
            }}
          />
          {fieldErrors.name && (
            <p id="profile-name-error" className={fieldErrorClass}>
              {fieldErrors.name}
            </p>
          )}

          <GenderField
            idPrefix="profile"
            className="mt-5"
            value={gender}
            error={fieldErrors.gender}
            onChange={(value) => {
              setGender(value);
              clearFieldError("gender");
            }}
          />

          <label className={`${labelClass} mt-5`} htmlFor="profile-dob">
            Date of birth
          </label>
          <DateInput
            id="profile-dob"
            className={inputClass}
            autoComplete="bday"
            min="1900-01-01"
            max={today()}
            value={dob}
            aria-invalid={Boolean(fieldErrors.dob)}
            aria-describedby={fieldErrors.dob ? "profile-dob-error" : undefined}
            onChange={(event) => {
              setDob(event.target.value);
              clearFieldError("dob");
            }}
          />
          {fieldErrors.dob && (
            <p id="profile-dob-error" className={fieldErrorClass}>
              {fieldErrors.dob}
            </p>
          )}

          {messages}
          <SubmitButton
            busy={working}
            busyLabel={leaving ? "Signing you in…" : "Creating account…"}
            className={submitClass}
          >
            Create account
          </SubmitButton>
        </form>
      )}

    </div>
  );
}
