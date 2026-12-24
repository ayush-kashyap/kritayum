"use client";

import { KeyRound } from "lucide-react";
import { useState, type FormEvent } from "react";
import PasswordField from "@/app/components/forms/password-input";
import { primaryButtonClass, secondaryButtonClass } from "@/app/components/forms/styles";
import SubmitButton from "@/app/components/forms/submit-button";
import { GENERIC_ERROR, sendJson } from "@/app/lib/api-client";
import { PASSWORD_MIN, passwordProblem } from "@/app/lib/password-rules";
import { Section } from "../account-ui";

type Field = "currentPassword" | "password" | "confirm";

const dateFormat = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });

// Changing the password takes the current one, so a signed-in device left open isn't enough to
// lock the customer out. Saving signs out every other device.
export default function PasswordForm({ email, passwordSetAt }: { email: string; passwordSetAt: string | null }) {
  const [changedAt, setChangedAt] = useState(passwordSetAt);
  const [editing, setEditing] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<Field, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function clear(field: Field) {
    setFieldErrors((errors) => ({ ...errors, [field]: undefined }));
    setError(null);
  }

  function close() {
    setEditing(false);
    setCurrentPassword("");
    setPassword("");
    setConfirm("");
    setFieldErrors({});
    setError(null);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const errors: Partial<Record<Field, string>> = {};
    if (!currentPassword) errors.currentPassword = "Enter your current password";
    const problem = passwordProblem(password, email);
    if (problem) errors.password = problem;
    else if (confirm !== password) errors.confirm = "The passwords don't match";
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }
    setBusy(true);
    setError(null);
    const { status, data } = await sendJson<{ passwordSetAt: string }>("/api/account/password", "POST", { currentPassword, password });
    setBusy(false);
    if (status === 200) {
      setChangedAt(data.passwordSetAt ?? new Date().toISOString());
      close();
      setNotice("Password changed. Other devices have been signed out.");
      return;
    }
    if (data.fields) setFieldErrors(data.fields as Partial<Record<Field, string>>);
    else setError(data.error ?? GENERIC_ERROR);
  }

  return (
    <Section icon={KeyRound} title="Password" description="You sign in with your email address and this password." headingId="password">
      {!editing && (
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-foreground/80">
            {changedAt ? `Last changed on ${dateFormat.format(new Date(changedAt))}.` : "No password yet."}
          </p>
          <button
            type="button"
            className={secondaryButtonClass}
            onClick={() => {
              setNotice(null);
              setEditing(true);
            }}
          >
            Change password
          </button>
          {notice && (
            <p role="status" className="w-full text-sm text-foreground/70">
              {notice}
            </p>
          )}
        </div>
      )}

      {editing && (
        <form onSubmit={onSubmit} noValidate className="max-w-md">
          <input type="email" autoComplete="username" value={email} readOnly hidden />
          <PasswordField
            id="current-password"
            label="Current password"
            kind="current"
            autoFocus
            value={currentPassword}
            error={fieldErrors.currentPassword}
            onChange={(value) => {
              setCurrentPassword(value);
              clear("currentPassword");
            }}
          />
          <PasswordField
            id="new-password"
            className="mt-5"
            label="New password"
            kind="new"
            value={password}
            hint={`At least ${PASSWORD_MIN} characters. Longer is stronger.`}
            error={fieldErrors.password}
            onChange={(value) => {
              setPassword(value);
              clear("password");
            }}
          />
          <PasswordField
            id="new-password-confirm"
            className="mt-5"
            label="Type it again"
            kind="new"
            value={confirm}
            error={fieldErrors.confirm}
            onChange={(value) => {
              setConfirm(value);
              clear("confirm");
            }}
          />
          {error && (
            <p role="alert" className="mt-4 text-sm text-destructive">
              {error}
            </p>
          )}
          <p className="mt-4 text-sm text-foreground/70">
            Forgotten it? Sign out, then choose <b>Forgot password?</b> on the sign-in page.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <SubmitButton busy={busy} busyLabel="Saving…" className={primaryButtonClass}>
              Save password
            </SubmitButton>
            <button type="button" className={secondaryButtonClass} disabled={busy} onClick={close}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </Section>
  );
}
