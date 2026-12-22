"use client";

import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { Section } from "@/app/(shop)/account/account-ui";
import { dangerButtonClass, secondaryButtonClass } from "@/app/components/forms/styles";
import { GENERIC_ERROR, sendJson } from "@/app/lib/api-client";

// Deletes the product for good, after asking once more
export default function DeleteProduct({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const startRef = useRef<HTMLButtonElement>(null);

  async function onDelete() {
    setBusy(true);
    setError(null);
    const { status, data } = await sendJson(`/api/admin/products/${id}`, "DELETE");
    // Gone already counts as done
    if (status === 200 || status === 404) {
      router.push("/v1/admin/products?deleted=1");
      return;
    }
    setBusy(false);
    setError(data.error ?? GENERIC_ERROR);
  }

  return (
    <Section
      tone="danger"
      icon={Trash2}
      title="Delete product"
      headingId="delete-product"
      description="This removes it for good. Customers who have it in their cart will see it as no longer available. To take it off the shop for a while, untick “Show in the shop” instead."
    >
      {confirming ? (
        <div role="group" aria-labelledby="delete-confirm">
          <p id="delete-confirm" className="font-bold">
            Delete &ldquo;{name}&rdquo;? This can&apos;t be undone.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" className={dangerButtonClass} disabled={busy} onClick={() => void onDelete()} autoFocus>
              {busy ? "Deleting…" : "Yes, delete it"}
            </button>
            <button
              type="button"
              className={secondaryButtonClass}
              disabled={busy}
              onClick={() => {
                setConfirming(false);
                setError(null);
                // Back to the button that opened the question, so keyboard users don't lose their place
                requestAnimationFrame(() => startRef.current?.focus());
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button ref={startRef} type="button" className={`${secondaryButtonClass} border-destructive/50 text-destructive hover:bg-destructive/5`} onClick={() => setConfirming(true)}>
          Delete product
        </button>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}
    </Section>
  );
}
