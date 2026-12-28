"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { primaryButtonClass } from "@/app/components/forms/styles";
import { GENERIC_ERROR, sendJson } from "@/app/lib/api-client";

const smallButtonClass =
  "cursor-pointer rounded-lg border px-3 py-1.5 text-sm font-bold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60";
const outlineButtonClass = `${smallButtonClass} border-primary/40 text-brand hover:bg-primary/5`;

// Emails the customers waiting for a size that's back, after a check (lib/restock.ts). Each answer
// sends a batch, so it asks again until everyone waiting has been emailed.
export function SendRestockEmails({ productId, name, size, waiting }: { productId: string; name: string; size: string; waiting: number }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(0);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const openRef = useRef<HTMLButtonElement>(null);
  const working = sending || pending;

  async function send() {
    setSending(true);
    setError(null);
    let total = 0;
    let left = waiting;
    for (;;) {
      const { status, data } = await sendJson<{ sent: number; waiting: number }>("/api/admin/restock", "POST", { productId, size });
      total += typeof data.sent === "number" ? data.sent : 0;
      if (typeof data.waiting === "number") left = data.waiting;
      setSent(total);
      if (status !== 200) {
        setError(data.error ?? GENERIC_ERROR);
        break;
      }
      // Done, or nothing more went (another click is sending them)
      if (left === 0 || !data.sent) break;
    }
    setSending(false);
    setConfirming(false);
    if (left === 0) setDone(true);
    // The row goes once nobody is left waiting, so the result stays here instead
    else startTransition(() => router.refresh());
  }

  if (done) {
    return (
      <p role="status" className="font-bold text-brand">
        Sent to {sent}.
      </p>
    );
  }

  return (
    <div className="flex flex-col items-start gap-1.5">
      {confirming ? (
        <div role="group" aria-labelledby={`send-${productId}-${size}`} className="flex flex-wrap items-center gap-2">
          <span id={`send-${productId}-${size}`} className="font-bold">
            Email {waiting} {waiting === 1 ? "customer" : "customers"}?
          </span>
          <button type="button" className={`${primaryButtonClass} h-9 px-3 text-sm`} disabled={working} autoFocus onClick={() => void send()}>
            {sending ? `Sending… ${sent}/${waiting}` : "Send"}
          </button>
          <button
            type="button"
            className={outlineButtonClass}
            disabled={working}
            onClick={() => {
              setConfirming(false);
              requestAnimationFrame(() => openRef.current?.focus());
            }}
          >
            Cancel
          </button>
        </div>
      ) : (
        <button
          ref={openRef}
          type="button"
          className={outlineButtonClass}
          disabled={working}
          aria-label={`Send email: ${name}, size ${size}`}
          onClick={() => setConfirming(true)}
        >
          Send email
        </button>
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {sent > 0 ? `Sent to ${sent}. ` : ""}
          {error}
        </p>
      )}
    </div>
  );
}
