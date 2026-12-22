"use client";

import { useRouter } from "next/navigation";
import { RotateCw } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { primaryButtonClass } from "@/app/components/forms/styles";
import { GENERIC_ERROR, sendJson } from "@/app/lib/api-client";

// Sends the email again to the people it didn't reach
export function SendToTheRest({ id, count }: { id: string; count: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const working = busy || pending;

  async function send() {
    setBusy(true);
    setError(null);
    const { status, data } = await sendJson(`/api/admin/emails/${id}/send`, "POST");
    setBusy(false);
    if (status === 200 || (status === 409 && data.reason === "nothing-left")) {
      startTransition(() => router.replace(`/v1/admin/emails/${id}?sent=1`, { scroll: false }));
      return;
    }
    setError(data.error ?? GENERIC_ERROR);
  }

  return (
    <div>
      <button type="button" className={primaryButtonClass} disabled={working} onClick={() => void send()}>
        <RotateCw className={`size-5 ${working ? "motion-safe:animate-spin" : ""}`} aria-hidden="true" />
        {working ? "Sending…" : `Send to the ${count === 1 ? "one" : count} it didn't reach`}
      </button>
      {error && (
        <p role="alert" className="mt-3 text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

// While it's still sending, the page fetches the latest every few seconds
export function KeepUpdating() {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}
