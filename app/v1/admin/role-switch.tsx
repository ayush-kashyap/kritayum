"use client";

import { ChevronDown, Eye } from "lucide-react";
import { useState } from "react";
import { GENERIC_ERROR, sendJson } from "@/app/lib/api-client";
import { ROLES, STAFF_ROLES, type GrantableRole, type StaffRole } from "@/app/lib/staff-roles";

// Asks the server to show the panel as role (null: as the super admin again), then loads the page
// afresh, so every part of it, the shop's Edit buttons included, follows the new role
async function viewAs(role: GrantableRole | null) {
  const { status, data } = await sendJson("/api/admin/view-as", "POST", { role });
  if (status === 200) {
    window.location.reload();
    return null;
  }
  return data.error ?? GENERIC_ERROR;
}

// Shrinks rather than pushing the header's icons off a narrow phone
const chipClass = "h-9 min-w-0 rounded-full border px-3 text-xs font-bold whitespace-nowrap sm:text-sm";

// The super admin's role in the header, as a choice of the role to view the panel as
export default function RoleSwitch({ role }: { role: StaffRole }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const viewing = role !== "super-admin";

  async function onChange(next: string) {
    setBusy(true);
    setError(null);
    const failed = await viewAs(next === "super-admin" ? null : (next as GrantableRole));
    if (failed) {
      setBusy(false);
      setError(failed);
    }
  }

  return (
    <div className="relative min-w-0">
      <label htmlFor="view-as" className="sr-only">
        Your role. Choose another to view the panel as it
      </label>
      <div className="relative min-w-0">
        {viewing && <Eye className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2" aria-hidden="true" />}
        <select
          id="view-as"
          value={role}
          disabled={busy}
          onChange={(event) => void onChange(event.target.value)}
          className={`${chipClass} w-full max-w-40 cursor-pointer appearance-none truncate pr-8 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-wait disabled:opacity-60 ${
            viewing ? "border-primary bg-primary pl-8 text-primary-foreground" : "border-primary/40 bg-transparent text-brand"
          }`}
        >
          <option value="super-admin">{ROLES["super-admin"].label}</option>
          <optgroup label="View the panel as">
            {STAFF_ROLES.map((option) => (
              <option key={option} value={option}>
                {ROLES[option].label}
              </option>
            ))}
          </optgroup>
        </select>
        <ChevronDown
          className={`pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 ${viewing ? "text-primary-foreground" : "text-muted-foreground"}`}
          aria-hidden="true"
        />
      </div>
      {error && (
        <p role="alert" className="absolute top-full right-0 mt-2 w-60 rounded-xl border bg-card p-3 text-sm text-destructive shadow-lg">
          {error}
        </p>
      )}
    </div>
  );
}

// Everyone else's role in the header
export function RoleChip({ role }: { role: StaffRole }) {
  return (
    <span className={`${chipClass} inline-flex max-w-40 items-center border-primary/40 text-brand`}>
      <span className="sr-only">Your role: </span>
      <span className="truncate">{ROLES[role].label}</span>
    </span>
  );
}

// Above every page while a super admin views the panel as another role, with the way back
export function ViewingAsNotice({ role }: { role: GrantableRole }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onBack() {
    setBusy(true);
    setError(null);
    const failed = await viewAs(null);
    if (failed) {
      setBusy(false);
      setError(failed);
    }
  }

  return (
    <section
      aria-label="Viewing as another role"
      className="mb-6 flex flex-col gap-3 rounded-xl border border-primary bg-primary/10 px-4 py-3 sm:flex-row sm:items-center print:hidden"
    >
      <Eye className="hidden size-5 shrink-0 text-brand sm:block" aria-hidden="true" />
      <p className="flex-1 text-sm">
        <span className="font-bold text-brand">You&apos;re viewing the panel as {ROLES[role].label}.</span> Pages and actions follow this role until
        you switch back, for 2 hours at most. Changes you make are real and saved under your name.
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={() => void onBack()}
        className="h-10 shrink-0 cursor-pointer rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-wait disabled:opacity-60"
      >
        {busy ? "Switching…" : "Back to super admin"}
      </button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
