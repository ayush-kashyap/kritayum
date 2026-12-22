"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { GENERIC_ERROR, sendJson } from "@/app/lib/api-client";

// Hides a product from the shop, or shows it again, straight from the list
export default function VisibilityButton({ id, name, visible }: { id: string; name: string; visible: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    setBusy(true);
    setError(null);
    const { status, data } = await sendJson(`/api/admin/products/${id}`, "PATCH", { visible: !visible });
    setBusy(false);
    if (status === 200) startTransition(() => router.refresh());
    else setError(data.error ?? GENERIC_ERROR);
  }

  const working = busy || pending;
  return (
    <div className="flex flex-col items-end">
      <button
        type="button"
        onClick={() => void toggle()}
        disabled={working}
        aria-label={`${visible ? "Hide" : "Show"} ${name}`}
        className="cursor-pointer rounded-lg border border-primary/50 px-3 py-1.5 text-sm font-bold whitespace-nowrap text-brand hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
      >
        {working ? "Saving…" : visible ? "Hide" : "Show"}
      </button>
      {error && (
        <p role="alert" className="mt-1 max-w-48 text-right text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
