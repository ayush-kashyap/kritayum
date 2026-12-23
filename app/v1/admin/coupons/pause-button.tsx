"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { GENERIC_ERROR, sendJson } from "@/app/lib/api-client";

// Pauses a coupon, so it can't be used, or lets it be used again. Carts that have it applied show
// it can't be used while it's paused.
export default function PauseButton({ id, code, active }: { id: string; code: string; active: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  async function toggle() {
    setBusy(true);
    setError(null);
    const { status, data } = await sendJson(`/api/admin/coupons/${id}`, "PATCH", { active: !active });
    setBusy(false);
    if (status === 200) {
      startTransition(() => router.refresh());
      return;
    }
    setError(data.error ?? GENERIC_ERROR);
  }

  const working = busy || pending;
  return (
    <>
      <button
        type="button"
        className="cursor-pointer rounded-lg border border-primary/40 px-3 py-1 text-sm font-bold whitespace-nowrap text-brand hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
        disabled={working}
        aria-label={`${active ? "Pause" : "Resume"} ${code}`}
        onClick={() => void toggle()}
      >
        {working ? "Saving…" : active ? "Pause" : "Resume"}
      </button>
      {error && (
        <span role="alert" className="mt-1 block text-xs text-destructive">
          {error}
        </span>
      )}
    </>
  );
}
