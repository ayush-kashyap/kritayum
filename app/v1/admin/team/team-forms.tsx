"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent } from "react";
import Select from "@/app/components/forms/select";
import { dangerButtonClass, fieldErrorClass, hintClass, inputClass, labelClass, primaryButtonClass } from "@/app/components/forms/styles";
import { GENERIC_ERROR, sendJson } from "@/app/lib/api-client";
import { ROLES, type GrantableRole } from "@/app/lib/staff-roles";
import type { IssuedInvite } from "@/app/lib/team-invites";
import { rememberCode } from "./invite-list";

// Keeps the code of an invitation just sent, for its row under Invitations, and says what happened
function noteInvite(data: { invite?: IssuedInvite }) {
  const invite = data.invite;
  if (!invite) return null;
  rememberCode(invite.id, invite.code, invite.codeExpiresAt);
  return invite.emailed
    ? `Invitation emailed to ${invite.email}. Their code is under Invitations: give it to them yourself.`
    : `${invite.email} is invited, but the email couldn't be sent. Email it again under Invitations.`;
}

// Invites someone to a role. roles: the ones the signed-in person can give; the server checks again.
// They join once they accept with the code the page then shows under Invitations.
export function AddMember({ roles }: { roles: GrantableRole[] }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<GrantableRole>(roles[roles.length - 1]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [sent, setSent] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const emailRef = useRef<HTMLInputElement>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setFields({});
    setSent(null);
    const { status, data } = await sendJson<{ invite: IssuedInvite }>("/api/admin/team", "POST", { email, role });
    setBusy(false);
    if (status === 201) {
      setSent(noteInvite(data));
      setEmail("");
      startTransition(() => router.refresh());
      return;
    }
    setFields(data.fields ?? {});
    setError(data.fields ? null : (data.error ?? GENERIC_ERROR));
    if (data.fields?.email) emailRef.current?.focus();
  }

  return (
    <form onSubmit={(event) => void onSubmit(event)} noValidate>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-[minmax(0,1fr)_14rem]">
        <div>
          <label htmlFor="member-email" className={labelClass}>
            Email address
          </label>
          <input
            ref={emailRef}
            id="member-email"
            type="email"
            autoComplete="off"
            required
            maxLength={254}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-invalid={fields.email ? true : undefined}
            aria-describedby={fields.email ? "member-email-error" : "member-email-hint"}
            className={inputClass}
          />
          {fields.email ? (
            <p id="member-email-error" className={fieldErrorClass}>
              {fields.email}
            </p>
          ) : (
            <p id="member-email-hint" className={hintClass}>
              The address they sign in with. They&apos;re emailed an invitation, and join once they enter the code you&apos;ll see under Invitations.
            </p>
          )}
        </div>
        <div>
          <label htmlFor="member-role" className={labelClass}>
            Role
          </label>
          <Select
            id="member-role"
            value={role}
            onChange={(event) => setRole(event.target.value as GrantableRole)}
            aria-invalid={fields.role ? true : undefined}
            aria-describedby={fields.role ? "member-role-error" : undefined}
          >
            {roles.map((option) => (
              <option key={option} value={option}>
                {ROLES[option].label}
              </option>
            ))}
          </Select>
          {fields.role && (
            <p id="member-role-error" className={fieldErrorClass}>
              {fields.role}
            </p>
          )}
        </div>
      </div>
      <button type="submit" className={`${primaryButtonClass} mt-5`} disabled={busy}>
        {busy ? "Sending…" : "Send invitation"}
      </button>
      {sent && (
        <p role="status" className="mt-4 rounded-xl bg-primary/10 px-4 py-3 text-sm font-bold text-brand">
          {sent}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}

const smallButtonClass =
  "cursor-pointer rounded-lg border px-3 py-1.5 text-sm font-bold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60";

// Changes someone's role or takes them off the team, for a person the signed-in one can manage.
// Each request says the role shown here, so a change made meanwhile by someone else isn't overwritten.
// A lower role applies at once; a higher or different one is an invitation they accept with a code.
export function MemberActions({ id, email, role, roles }: { id: string; email: string; role: GrantableRole; roles: GrantableRole[] }) {
  const router = useRouter();
  const [next, setNext] = useState<GrantableRole>(role);
  // When the role changes (after a save, or someone else's change), the choice starts from it again
  const [shown, setShown] = useState(role);
  if (shown !== role) {
    setShown(role);
    setNext(role);
  }
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const removeRef = useRef<HTMLButtonElement>(null);
  const working = busy || pending;

  async function send(method: "PATCH" | "DELETE", body: object) {
    setBusy(true);
    setError(null);
    setNotice(null);
    const { status, data } = await sendJson<{ invite: IssuedInvite }>(`/api/admin/team/${id}`, method, body);
    setBusy(false);
    setConfirming(false);
    if (status !== 200) setError(data.fields?.role ?? data.error ?? GENERIC_ERROR);
    else if (data.invite) {
      setNotice(noteInvite(data));
      // They keep the role they have until they accept, so the choice goes back to it
      setNext(role);
    }
    // Shows the team as it is now, also after a change someone else made meanwhile
    if (status === 200 || status === 404 || status === 409) startTransition(() => router.refresh());
  }

  const selectId = `role-${id}`;
  return (
    <div className="flex flex-col items-end gap-2">
      {confirming ? (
        <div role="group" aria-labelledby={`remove-${id}`} className="flex flex-wrap items-center justify-end gap-2">
          <span id={`remove-${id}`} className="text-sm font-bold">
            Take {email} off the team?
          </span>
          <button
            type="button"
            className={`${dangerButtonClass} h-9 px-3 text-sm`}
            disabled={working}
            autoFocus
            onClick={() => void send("DELETE", { from: role })}
          >
            {working ? "Removing…" : "Yes, remove"}
          </button>
          <button
            type="button"
            className={`${smallButtonClass} border-primary/40 text-brand hover:bg-primary/5`}
            disabled={working}
            onClick={() => {
              setConfirming(false);
              // Back to the button that opened the question, so keyboard users don't lose their place
              requestAnimationFrame(() => removeRef.current?.focus());
            }}
          >
            Cancel
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <label htmlFor={selectId} className="sr-only">
            Role for {email}
          </label>
          <select
            id={selectId}
            value={next}
            disabled={working}
            onChange={(event) => setNext(event.target.value as GrantableRole)}
            className="h-9 cursor-pointer rounded-lg border border-primary/40 bg-transparent px-2 text-sm focus:border-primary focus:ring-2 focus:ring-ring/60 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
          >
            {roles.map((option) => (
              <option key={option} value={option}>
                {ROLES[option].label}
              </option>
            ))}
          </select>
          {next !== role && (
            <button
              type="button"
              className={`${smallButtonClass} border-primary bg-primary text-primary-foreground hover:opacity-90`}
              disabled={working}
              onClick={() => void send("PATCH", { from: role, to: next })}
            >
              {working ? "Saving…" : "Save"}
            </button>
          )}
          <button
            ref={removeRef}
            type="button"
            className={`${smallButtonClass} border-destructive/50 text-destructive hover:bg-destructive/5`}
            disabled={working}
            aria-label={`Remove ${email}`}
            onClick={() => setConfirming(true)}
          >
            Remove
          </button>
        </div>
      )}
      {notice && (
        <span role="status" className="max-w-72 text-right text-xs font-bold text-brand">
          {notice}
        </span>
      )}
      {error && (
        <span role="alert" className="text-right text-xs text-destructive">
          {error}
        </span>
      )}
    </div>
  );
}
