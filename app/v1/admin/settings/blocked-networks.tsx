"use client";

import { useRouter } from "next/navigation";
import { ShieldBan } from "lucide-react";
import { useState, useTransition } from "react";
import { Section } from "@/app/(shop)/account/account-ui";
import { secondaryButtonClass } from "@/app/components/forms/styles";
import { GENERIC_ERROR, sendJson } from "@/app/lib/api-client";

export type BlockedNetworkRow = { network: string; blockedOn: string; note: string | null };

// Networks that asked for too many codes in a row and can't get any more (lib/code-guard.ts)
export default function BlockedNetworks({ networks }: { networks: BlockedNetworkRow[] }) {
  const router = useRouter();
  const [rows, setRows] = useState(networks);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  async function unblock(network: string) {
    setBusy(network);
    setError(null);
    setNotice(null);
    const { status, data } = await sendJson("/api/admin/blocked-networks", "DELETE", { network });
    setBusy(null);
    if (status === 200 || status === 404) {
      setRows((current) => current.filter((row) => row.network !== network));
      setNotice(status === 200 ? `Unblocked ${network}. It can ask for codes again.` : (data.error ?? null));
      startTransition(() => router.refresh());
      return;
    }
    setError(data.error ?? GENERIC_ERROR);
  }

  return (
    <Section
      icon={ShieldBan}
      title="Blocked networks"
      description="Networks that asked for 6 codes in a row and then another. They can't get sign-in codes any more, but anyone on them can still sign in with a password. Unblock one when a customer writes in."
      headingId="blocked-networks"
    >
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No networks are blocked.</p>
      ) : (
        <ul className="max-h-96 divide-y overflow-y-auto rounded-xl border">
          {rows.map((row) => (
            <li key={row.network} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <p className="font-mono text-sm font-bold break-all">{row.network}</p>
                <p className="text-sm text-muted-foreground">
                  Blocked {row.blockedOn}
                  {row.note ? ` · ${row.note}` : ""}
                </p>
              </div>
              <button
                type="button"
                className={`${secondaryButtonClass} shrink-0`}
                disabled={busy !== null}
                aria-label={`Unblock ${row.network}`}
                onClick={() => void unblock(row.network)}
              >
                {busy === row.network ? "Unblocking…" : "Unblock"}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div aria-live="polite">
        {notice && <p className="mt-4 text-sm text-brand">{notice}</p>}
        {error && (
          <p role="alert" className="mt-4 text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
    </Section>
  );
}
