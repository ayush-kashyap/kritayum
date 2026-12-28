"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { secondaryButtonClass } from "@/app/components/forms/styles";
import { GENERIC_ERROR, sendJson } from "@/app/lib/api-client";

// Moves the printed orders that are still placed on to packed
export default function MarkPacked({ numbers }: { numbers: string[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function mark() {
    setBusy(true);
    setError(null);
    const { status, data } = await sendJson<{ packed: number }>("/api/admin/orders/packed", "POST", { numbers });
    setBusy(false);
    if (status !== 200) return setError(data.error ?? GENERIC_ERROR);
    startTransition(() => router.refresh());
  }

  return (
    <div>
      <button type="button" className={secondaryButtonClass} disabled={busy || pending} onClick={() => void mark()}>
        {busy || pending ? "Saving…" : `Mark ${numbers.length === 1 ? "as" : `${numbers.length}`} packed`}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
