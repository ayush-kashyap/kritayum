"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import CodeInput, { CODE_LENGTH } from "@/app/components/forms/code-input";
import DateInput from "@/app/components/forms/date-input";
import GenderField, { type Gender } from "@/app/components/forms/gender-field";
import PasswordField from "@/app/components/forms/password-input";
import {
  fieldErrorClass,
  inputClass,
  labelClass,
  primaryButtonClass,
  textButtonClass,
} from "@/app/components/forms/styles";
import SubmitButton from "@/app/components/forms/submit-button";
import { countdownText, GENERIC_ERROR, sendJson, today, wrongCodeText, type ApiData } from "@/app/lib/api-client";
import { PASSWORD_MIN, passwordProblem } from "@/app/lib/password-rules";
import { SUPPORT_EMAIL } from "@/app/lib/site";

// sign-in: email and password, the usual way in. The rest is the emailed-code path, to sign in with
// a code instead ("code"), to create an account ("create") or to set or reset a password ("reset"):
// email, then code, then the details or the password when they're needed.
type Step = "sign-in" | "email" | "code" | "profile" | "password";
type Intent = "create" | "reset" | "code";
type Field = "name" | "gender" | "dob" | "password" | "confirm";

const submitClass = `${primaryButtonClass} mt-6 w-full`;
const PASSWORD_HINT = `At least ${PASSWORD_MIN} characters. Longer is stronger.`;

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
  const [step, setStep] = useState<Step>("sign-in");
  const [intent, setIntent] = useState<Intent>("create");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [code, setCode] = useState("");
  const [codeInvalid, setCodeInvalid] = useState(false);
  const [name, setName] = useState("");
  const [gender, setGender] = useState<Gender | "">("");
  const [dob, setDob] = useState("");
  // Whether the account being reset already had a password, for the heading
  const [hadPassword, setHadPassword] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<Field, string>>>({});
  const [busy, setBusy] = useState(false);
  // Signed in and on the way to returnPath: the form stays busy until the page changes
  const [leaving, setLeaving] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  // How many more codes can be asked for today, and whether today's are all used
  const [codesLeft, setCodesLeft] = useState<number | null>(null);
  const [dailyLimit, setDailyLimit] = useState(false);
  // Seconds until codes can be entered again, after 5 tries in half an hour
  const [codeLockedFor, setCodeLockedFor] = useState(0);
  // Codes already turned down, so typing one again doesn't ask the server again
  const rejectedCodes = useRef(new Set<string>());
  // Which address the last code went to, so a "wait" for that address goes on to the code
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null);
  const codeInputRef = useRef<HTMLInputElement>(null);
  const working = busy || leaving;
  const noMoreCodes = dailyLimit || codesLeft === 0;

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn((seconds) => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  useEffect(() => {
    if (codeLockedFor <= 0) return;
    const timer = setTimeout(() => setCodeLockedFor((seconds) => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [codeLockedFor]);

  function clearFieldError(field: Field) {
    setFieldErrors((errors) => ({ ...errors, [field]: undefined }));
  }

  function clearMessages() {
    setError(null);
    setNotice(null);
    setFieldErrors({});
  }

  // keepCode: the profile and password steps send the code again with what they add
  function goTo(next: Step, nextIntent?: Intent, { keepCode = false } = {}) {
    clearMessages();
    if (nextIntent) setIntent(nextIntent);
    setPassword("");
    setConfirm("");
    if (!keepCode) setCode("");
    setCodeInvalid(false);
    setStep(next);
  }

  // Empties the boxes after a wrong or expired code and puts the cursor back, ready to type again
  function resetCode() {
    setCode("");
    setCodeInvalid(true);
    requestAnimationFrame(() => codeInputRef.current?.focus());
  }

  function leave() {
    setLeaving(true);
    // A full page load, so every part of the site shows the customer as signed in
    window.location.replace(returnPath);
  }

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    clearMessages();
    const { status, data } = await postJson("/api/auth/sign-in", { email, password });
    setBusy(false);
    if (status === 200 && data.user) return leave();
    setError(data.error ?? GENERIC_ERROR);
    // Accounts made before passwords have none yet: a code leads to setting one
    if (data.reason === "wrong-password") setNotice("No password yet, or forgotten it? Sign in with an emailed code instead.");
  }

  // The answer to asking for a code, whichever step asked
  function codeAnswer(status: number, data: ApiData, isResend: boolean) {
    const sentTo = email.trim().toLowerCase();
    if (status === 200) {
      setCodeSentTo(sentTo);
      rejectedCodes.current.clear();
      setStep("code");
      setCode("");
      setCodeInvalid(false);
      setResendIn(Number(data.resendInSeconds) || 60);
      setCodesLeft(typeof data.codesLeft === "number" ? data.codesLeft : null);
      if (isResend) setNotice("We sent a new code. Use the latest one.");
      return;
    }
    if (status === 429 && data.retryAfterSeconds) setResendIn(data.retryAfterSeconds);
    if (status === 429 && data.reason === "daily-limit") setDailyLimit(true);
    // A code went to this address moments ago and still works, so the customer can enter that one
    if (status === 429 && data.reason === "wait" && data.codeSent && codeSentTo === sentTo) {
      setStep("code");
      if (!isResend) setNotice("We sent you a code a moment ago. Check your inbox.");
      return;
    }
    setError(data.error ?? GENERIC_ERROR);
  }

  async function requestCode(isResend: boolean) {
    setBusy(true);
    setError(null);
    setNotice(null);
    const { status, data } = await postJson("/api/auth/request-code", { email, signIn: intent === "code" });
    setBusy(false);
    codeAnswer(status, data, isResend);
  }

  // Checks the password fields in the browser first, as the server will
  function passwordFieldErrors() {
    const errors: Partial<Record<Field, string>> = {};
    const problem = passwordProblem(password, email);
    if (problem) errors.password = problem;
    else if (confirm !== password) errors.confirm = "The passwords don't match";
    return errors;
  }

  async function verifyCode(finish: "check" | "profile" | "password", codeToCheck = code) {
    if (finish === "check") {
      // Entering is paused, or this code was already turned down: nothing to ask the server
      if (codeLockedFor > 0) return;
      if (rejectedCodes.current.has(codeToCheck)) {
        resetCode();
        setError("You already tried that code. Enter the one from the newest email.");
        return;
      }
    } else {
      const errors = passwordFieldErrors();
      if (Object.keys(errors).length > 0) {
        setFieldErrors(errors);
        return;
      }
    }
    setBusy(true);
    clearMessages();
    const body =
      finish === "profile"
        ? { email, code: codeToCheck, name, gender, dob, password }
        : finish === "password"
          ? { email, code: codeToCheck, password }
          : { email, code: codeToCheck, signIn: intent === "code" };
    const { status, data } = await postJson("/api/auth/verify-code", body);
    setBusy(false);

    if (data.status === "needs-profile") return goTo("profile", undefined, { keepCode: true });
    if (data.status === "needs-password") {
      setHadPassword(Boolean(data.reset));
      return goTo("password", undefined, { keepCode: true });
    }
    if ((status === 200 || status === 201) && data.user) return leave();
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
      rejectedCodes.current.add(codeToCheck);
      setStep("code");
      resetCode();
      if (data.retryAfterSeconds) setCodeLockedFor(data.retryAfterSeconds);
      setError(wrongCodeText(data));
      return;
    }
    // Codes were entered too many times just now: the message says how long to wait
    if (data.reason === "too-many-tries") {
      setStep("code");
      resetCode();
      if (data.retryAfterSeconds) setCodeLockedFor(data.retryAfterSeconds);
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
    if (isNew && next.length === CODE_LENGTH && !working) void verifyCode("check", next);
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

  const newPasswordFields = (idPrefix: string) => (
    <>
      <PasswordField
        id={`${idPrefix}-password`}
        className="mt-5"
        label={intent === "reset" && step === "password" ? "New password" : "Password"}
        kind="new"
        value={password}
        hint={PASSWORD_HINT}
        error={fieldErrors.password}
        autoFocus={step === "password"}
        onChange={(value) => {
          setPassword(value);
          clearFieldError("password");
        }}
      />
      <PasswordField
        id={`${idPrefix}-password-confirm`}
        className="mt-5"
        label="Type it again"
        kind="new"
        value={confirm}
        error={fieldErrors.confirm}
        onChange={(value) => {
          setConfirm(value);
          clearFieldError("confirm");
        }}
      />
    </>
  );

  const emailField = (autoFocus: boolean) => (
    <>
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
        autoFocus={autoFocus}
        value={email}
        onChange={(event) => {
          setEmail(event.target.value);
          // Another address may still have codes left today (this device's own limit still applies)
          setDailyLimit(false);
          setCodesLeft(null);
        }}
      />
    </>
  );

  return (
    <div className="w-full text-foreground">
      {step === "sign-in" && (
        <form onSubmit={signIn}>
          <StepHeading title="Sign in">Welcome back. Sign in with your email and password.</StepHeading>
          {emailField(true)}
          <PasswordField id="login-password" className="mt-5" label="Password" kind="current" value={password} onChange={setPassword} />
          <div className="mt-2 flex justify-end">
            <button type="button" className={`${textButtonClass} text-sm`} disabled={working} onClick={() => goTo("email", "reset")}>
              Forgot password?
            </button>
          </div>
          {messages}
          <SubmitButton busy={working} busyLabel={leaving ? "Signing you in…" : "Signing in…"} className={submitClass}>
            Sign in
          </SubmitButton>
          <p className="mt-4 text-center">
            <button type="button" className={`${textButtonClass} text-sm`} disabled={working} onClick={() => goTo("email", "code")}>
              Sign in with an emailed code instead
            </button>
          </p>
          <p className="mt-6 text-center text-foreground/80">
            New to Kritayum?{" "}
            <button type="button" className={`${textButtonClass} font-bold`} disabled={working} onClick={() => goTo("email", "create")}>
              Create an account
            </button>
          </p>
        </form>
      )}

      {step === "email" && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void requestCode(false);
          }}
        >
          <StepHeading title={intent === "create" ? "Create your account" : intent === "code" ? "Sign in with a code" : "Reset your password"}>
            {intent === "create"
              ? "We'll email you a 6-digit code to confirm your email. Then you'll choose a password."
              : intent === "code"
                ? "We'll email you a 6-digit code to sign in with. Your password is the quicker way next time."
                : "We'll email you a 6-digit code. Then you can choose a new password."}
          </StepHeading>
          {emailField(true)}
          {messages}
          {noMoreCodes && !error && (
            <p role="status" className="mt-4 text-center text-sm text-destructive">
              You&apos;ve had the most codes we send in a day. Try again tomorrow, or write to {SUPPORT_EMAIL}.
            </p>
          )}
          <SubmitButton busy={busy} busyLabel="Sending code…" disabled={noMoreCodes} className={submitClass}>
            Send code
          </SubmitButton>
          <p className="mt-6 text-center">
            <button type="button" className={textButtonClass} disabled={working} onClick={() => goTo("sign-in")}>
              {intent === "code" ? "Sign in with your password" : "Back to sign in"}
            </button>
          </p>
        </form>
      )}

      {step === "code" && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (code.length === CODE_LENGTH) void verifyCode("check");
          }}
        >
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
              readOnly={working || codeLockedFor > 0}
              inputRef={codeInputRef}
              describedBy={error ? "login-error" : undefined}
            />
          </div>
          {messages}
          {codeLockedFor > 0 && (
            <p className="mt-2 text-center text-sm font-bold text-foreground/80" aria-live="off">
              You can enter a code again in {countdownText(codeLockedFor)}.
            </p>
          )}
          <SubmitButton
            busy={working}
            busyLabel={leaving ? "Signing you in…" : "Checking…"}
            disabled={code.length !== CODE_LENGTH || codeLockedFor > 0}
            className={submitClass}
          >
            Continue
          </SubmitButton>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
            {noMoreCodes ? (
              <span className="text-foreground/70">That was the last code we can send today.</span>
            ) : (
              <button
                type="button"
                className={textButtonClass}
                disabled={working || resendIn > 0}
                onClick={() => void requestCode(true)}
              >
                {resendIn > 0 ? `Resend code in ${resendIn >= 120 ? `${Math.ceil(resendIn / 60)} min` : `${resendIn}s`}` : "Resend code"}
              </button>
            )}
            <button type="button" className={textButtonClass} disabled={working} onClick={() => goTo("email")}>
              Use a different email
            </button>
          </div>
          {codesLeft !== null && codesLeft > 0 && codesLeft <= 2 && (
            <p className="mt-3 text-sm text-foreground/70">
              You can ask for {codesLeft} more {codesLeft === 1 ? "code" : "codes"} today. Each one takes longer to send.
            </p>
          )}
          {noMoreCodes && (
            <p className="mt-3 text-sm text-foreground/70">
              If it doesn&apos;t arrive, check your spam folder, or write to {SUPPORT_EMAIL}.
            </p>
          )}
        </form>
      )}

      {step === "profile" && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void verifyCode("profile");
          }}
          noValidate
        >
          <StepHeading title="Create your account">Your email is confirmed. Add a few details and choose a password.</StepHeading>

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

          {/* For password managers: the account the new password belongs to */}
          <input type="email" autoComplete="username" value={email} readOnly hidden />
          {newPasswordFields("profile")}

          {messages}
          <SubmitButton busy={working} busyLabel={leaving ? "Signing you in…" : "Creating account…"} className={submitClass}>
            Create account
          </SubmitButton>
        </form>
      )}

      {step === "password" && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void verifyCode("password");
          }}
          noValidate
        >
          <StepHeading title={hadPassword ? "Choose a new password" : "Create your password"}>
            {hadPassword
              ? "Your email is confirmed. Your new password signs you out on every other device."
              : "Kritayum now signs in with a password. Choose the one you'll use from now on."}
          </StepHeading>
          <input type="email" autoComplete="username" value={email} readOnly hidden />
          {newPasswordFields("new")}
          {messages}
          <SubmitButton busy={working} busyLabel={leaving ? "Signing you in…" : "Saving…"} className={submitClass}>
            {hadPassword ? "Save and sign in" : "Create password"}
          </SubmitButton>
        </form>
      )}
    </div>
  );
}
