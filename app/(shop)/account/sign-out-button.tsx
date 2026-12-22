"use client";

import { LoaderCircle, LogOut } from "lucide-react";
import { useState } from "react";
import { signOut } from "@/app/lib/sign-out";

// "link" is underlined text; "menu" is a row that matches the account side menu
export default function SignOutButton({ variant = "link" }: { variant?: "link" | "menu" }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSignOut() {
    setBusy(true);
    setError(null);
    const failure = await signOut();
    if (!failure) {
      // A full page load, so every part of the site shows the customer as signed out
      window.location.replace("/");
      return;
    }
    setError(failure);
    setBusy(false);
  }

  const className =
    variant === "menu"
      ? "flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
      : "inline-flex cursor-pointer items-center gap-2 text-brand underline underline-offset-4 hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-60";

  return (
    <div>
      <button type="button" className={className} disabled={busy} onClick={() => void onSignOut()}>
        {variant === "menu" &&
          (busy ? (
            <LoaderCircle className="size-5 shrink-0 animate-spin" aria-hidden="true" />
          ) : (
            <LogOut className="size-5 shrink-0" aria-hidden="true" />
          ))}
        {busy ? "Signing out…" : "Sign out"}
      </button>
      {error && (
        <p role="alert" className="mt-2 px-3 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
