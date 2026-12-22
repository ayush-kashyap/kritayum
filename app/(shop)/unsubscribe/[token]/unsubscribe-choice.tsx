"use client";

import { useState } from "react";
import { primaryButtonClass, secondaryButtonClass } from "@/app/components/forms/styles";
import { GENERIC_ERROR, sendJson } from "@/app/lib/api-client";

// Unsubscribes, or subscribes again, with a button: opening the link alone changes nothing, as
// mail apps and link checkers open links in emails by themselves
export default function UnsubscribeChoice({ token, email, unsubscribed: startedUnsubscribed }: {
  token: string;
  email: string;
  unsubscribed: boolean;
}) {
  const [unsubscribed, setUnsubscribed] = useState(startedUnsubscribed);
  const [changed, setChanged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function choose(subscribed: boolean) {
    setBusy(true);
    setError(null);
    const { status, data } = await sendJson(`/api/email/unsubscribe/${encodeURIComponent(token)}`, "POST", { subscribed });
    setBusy(false);
    if (status === 200) {
      setUnsubscribed(!subscribed);
      setChanged(true);
      return;
    }
    setError(data.error ?? GENERIC_ERROR);
  }

  return (
    <div className="rounded-2xl border bg-card p-6 sm:p-8">
      <div role="status" aria-live="polite">
        {unsubscribed ? (
          <>
            <h1 className="text-2xl font-bold text-brand sm:text-3xl">{changed ? "You're unsubscribed" : "You're already unsubscribed"}</h1>
            <p className="mt-3 text-muted-foreground">
              Kritayum won&apos;t send news and offers to <span className="font-bold text-foreground">{email}</span> any more.
              Sign-in codes still arrive whenever you ask for one.
            </p>
          </>
        ) : (
          <>
            <h1 className="text-2xl font-bold text-brand sm:text-3xl">{changed ? "You're subscribed again" : "Unsubscribe from Kritayum emails?"}</h1>
            <p className="mt-3 text-muted-foreground">
              {changed ? "Thank you! We'll keep sending news and offers to " : "You'll stop getting news and offers from Kritayum at "}
              <span className="font-bold text-foreground">{email}</span>.
            </p>
          </>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-4 text-destructive">
          {error}
        </p>
      )}
      <div className="mt-6">
        {unsubscribed ? (
          <button type="button" className={secondaryButtonClass} disabled={busy} onClick={() => void choose(true)}>
            {busy ? "Subscribing…" : "Subscribe again"}
          </button>
        ) : (
          !changed && (
            <button type="button" className={primaryButtonClass} disabled={busy} onClick={() => void choose(false)}>
              {busy ? "Unsubscribing…" : "Unsubscribe"}
            </button>
          )
        )}
      </div>
    </div>
  );
}
