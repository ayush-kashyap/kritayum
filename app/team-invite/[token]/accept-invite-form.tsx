"use client";

import { useState, type FormEvent } from "react";
import { fieldErrorClass, hintClass, inputClass, labelClass, primaryButtonClass } from "@/app/components/forms/styles";
import SubmitButton from "@/app/components/forms/submit-button";
import { GENERIC_ERROR, sendJson } from "@/app/lib/api-client";
import { signOut } from "@/app/lib/sign-out";

// Why an invitation can't be accepted at all any more, so the form closes
const FINAL_REASONS = new Set(["not-found", "inviter-cant", "changed", "wrong-account"]);

// The code that accepts an invitation to the team. It's checked on the server; this only tidies it
// (capitals, without the spaces or dashes it may be read out with) and checks its length.
export default function AcceptInviteForm({
  token,
  codeLength,
  codeMinutes,
  invitedBy,
}: {
  token: string;
  codeLength: number;
  codeMinutes: number;
  invitedBy: string;
}) {
  const [code, setCode] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [accepted, setAccepted] = useState<string | null>(null);
  const [closed, setClosed] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const tidy = code.toUpperCase().replace(/[\s-]/g, "");
    if (!/^[A-Z0-9]+$/.test(tidy) || tidy.length !== codeLength) {
      setFieldError(`Enter all ${codeLength} letters and digits of the code`);
      return;
    }
    setBusy(true);
    const { status, data } = await sendJson<{ roleLabel: string }>("/api/team-invites/accept", "POST", { token, code: tidy });
    if (status === 200) {
      setAccepted(data.roleLabel ?? "your new role");
      // A full load, so the panel opens with the new role
      window.location.replace("/v1/admin");
      return;
    }
    setBusy(false);
    if (status === 401) {
      window.location.replace(`/login?next=${encodeURIComponent(`/team-invite/${token}`)}`);
      return;
    }
    if (data.reason === "password-required") {
      window.location.replace("/set-password");
      return;
    }
    if (data.reason === "wrong-code") {
      setFieldError(data.error ?? GENERIC_ERROR);
      return;
    }
    // A code that's used up or locked can't be tried again: the next one starts afresh
    if (data.reason === "code-expired" || data.reason === "code-locked") setCode("");
    if (data.reason && FINAL_REASONS.has(data.reason)) setClosed(true);
    setError(data.error ?? GENERIC_ERROR);
  }

  return (
    <form onSubmit={(event) => void onSubmit(event)} noValidate className="mt-8 w-full text-foreground">
      <label htmlFor="invite-code" className={labelClass}>
        Code
      </label>
      <input
        id="invite-code"
        type="text"
        autoComplete="one-time-code"
        autoCapitalize="characters"
        autoCorrect="off"
        spellCheck={false}
        autoFocus
        maxLength={codeLength + 10}
        value={code}
        disabled={closed || Boolean(accepted)}
        onChange={(event) => {
          setCode(event.target.value);
          setFieldError(null);
        }}
        aria-invalid={fieldError ? true : undefined}
        aria-describedby={fieldError ? "invite-code-error" : "invite-code-hint"}
        className={`${inputClass} font-mono tracking-widest uppercase`}
      />
      {fieldError ? (
        <p id="invite-code-error" role="alert" className={fieldErrorClass}>
          {fieldError}
        </p>
      ) : (
        <p id="invite-code-hint" className={hintClass}>
          The {codeLength} letters and digits {invitedBy} gives you. Each code works once, for {codeMinutes} minutes.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-4 text-center text-sm text-destructive">
          {error}
        </p>
      )}
      {accepted && (
        <p role="status" className="mt-4 rounded-xl bg-primary/10 px-4 py-3 text-center text-sm font-bold text-brand">
          You&apos;re on the team as {accepted}.
        </p>
      )}
      {!closed && (
        <SubmitButton
          busy={busy || Boolean(accepted)}
          busyLabel={accepted ? "Opening the admin panel…" : "Checking…"}
          className={`${primaryButtonClass} mt-6 w-full`}
        >
          Accept
        </SubmitButton>
      )}
    </form>
  );
}

// For someone signed in with another address: signs out, then on to sign in and back here
export function SwitchAccount({ loginPath }: { loginPath: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        className={`${primaryButtonClass} mt-6 w-full`}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const failure = await signOut();
          if (!failure) return window.location.replace(loginPath);
          setError(failure);
          setBusy(false);
        }}
      >
        {busy ? "Signing out…" : "Sign out and switch account"}
      </button>
      {error && (
        <p role="alert" className="mt-3 text-center text-sm text-destructive">
          {error}
        </p>
      )}
    </>
  );
}
