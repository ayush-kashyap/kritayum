"use client";

import { LogOut } from "lucide-react";
import { useState, type FormEvent } from "react";
import PasswordField from "@/app/components/forms/password-input";
import { primaryButtonClass } from "@/app/components/forms/styles";
import SubmitButton from "@/app/components/forms/submit-button";
import { GENERIC_ERROR, sendJson } from "@/app/lib/api-client";
import { PASSWORD_MIN, passwordProblem } from "@/app/lib/password-rules";
import { signOut } from "@/app/lib/sign-out";

type Field = "password" | "confirm";

// The page the customer was on before being sent here, when it was on this site; else the home page
function nextPage() {
  try {
    const from = new URL(document.referrer);
    if (from.origin === window.location.origin && !/^\/(set-password|login)\b/.test(from.pathname)) return from.pathname + from.search;
  } catch {
    // No referrer, or not a web address
  }
  return "/";
}

// For an account made before passwords: the first password, so the customer can always sign back in
export default function SetPasswordForm({ email, name }: { email: string; name: string }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<Field, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const firstName = name.trim().split(/\s+/)[0];

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const problem = passwordProblem(password, email);
    if (problem || confirm !== password) {
      setFieldErrors(problem ? { password: problem } : { confirm: "The passwords don't match" });
      return;
    }
    setBusy(true);
    const { status, data } = await sendJson("/api/account/password", "POST", { password });
    if (status === 200) {
      setLeaving(true);
      window.location.replace(nextPage());
      return;
    }
    setBusy(false);
    if (status === 401) {
      window.location.replace("/login");
      return;
    }
    if (data.fields) setFieldErrors(data.fields as Partial<Record<Field, string>>);
    else setError(data.error ?? GENERIC_ERROR);
  }

  return (
    <form onSubmit={onSubmit} noValidate className="w-full text-foreground">
      <div className="text-center">
        <h1 className="text-2xl font-bold text-balance sm:text-3xl">Create your password</h1>
        <p className="mt-2 text-balance text-foreground/70">
          {firstName ? `Hi ${firstName}, ` : ""}Kritayum now signs in with a password. Choose one to keep using your account.
        </p>
        <p className="mt-3 font-bold wrap-break-word">{email}</p>
      </div>
      {/* For password managers: the account the new password belongs to */}
      <input type="email" autoComplete="username" value={email} readOnly hidden />
      <PasswordField
        id="set-password"
        className="mt-8"
        label="Password"
        kind="new"
        autoFocus
        value={password}
        hint={`At least ${PASSWORD_MIN} characters. Longer is stronger.`}
        error={fieldErrors.password}
        onChange={(value) => {
          setPassword(value);
          setFieldErrors((errors) => ({ ...errors, password: undefined }));
        }}
      />
      <PasswordField
        id="set-password-confirm"
        className="mt-5"
        label="Type it again"
        kind="new"
        value={confirm}
        error={fieldErrors.confirm}
        onChange={(value) => {
          setConfirm(value);
          setFieldErrors((errors) => ({ ...errors, confirm: undefined }));
        }}
      />
      {error && (
        <p role="alert" className="mt-4 text-center text-sm text-destructive">
          {error}
        </p>
      )}
      <SubmitButton busy={busy || leaving} busyLabel={leaving ? "Taking you back…" : "Saving…"} className={`${primaryButtonClass} mt-6 w-full`}>
        Create password
      </SubmitButton>
    </form>
  );
}

// The way out for someone who'd rather not set a password now
export function SignOutInstead() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="-ml-2">
      <button
        type="button"
        className="flex cursor-pointer items-center gap-1.5 rounded-lg p-2 text-brand hover:bg-primary/5 disabled:cursor-not-allowed disabled:opacity-60"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const failure = await signOut();
          if (!failure) return window.location.replace("/");
          setError(failure);
          setBusy(false);
        }}
      >
        <LogOut className="size-5" aria-hidden="true" />
        {busy ? "Signing out…" : "Sign out"}
      </button>
      {error && (
        <p role="alert" className="px-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
