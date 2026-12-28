"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bell, BellRing } from "lucide-react";
import { useEffect, useState } from "react";
import { GENERIC_ERROR, sendJson } from "@/app/lib/api-client";

type Waiting = { signedIn: boolean; sizes: string[] };

const chipClass =
  "flex h-10 min-w-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60";

// "Notify me" for a product's sold-out sizes: a signed-in customer picks the sizes to be emailed about,
// once, when they're back. Guests are asked to sign in first. open: shown at once, as when every size
// is sold out; otherwise a link opens it. What they're waiting for is asked for as the page opens.
export default function RestockAlerts({ productId, sizes, open: startOpen }: { productId: string; sizes: string[]; open: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(startOpen);
  const [waiting, setWaiting] = useState<Waiting | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: "done" | "error"; text: string } | null>(null);
  const url = `/api/products/${productId}/restock-alerts`;

  // Asked as the page opens: pieces held for someone's payment that ran out may be back, and then
  // the page is loaded again to show them
  useEffect(() => {
    if (waiting) return;
    let live = true;
    fetch(url)
      .then((response) =>
        response.ok
          ? (response.json() as Promise<Partial<Waiting> & { stockChanged?: boolean }>)
          : Promise.reject(new Error(String(response.status))),
      )
      .then((data) => {
        if (!live) return;
        setWaiting({ signedIn: data.signedIn === true, sizes: Array.isArray(data.sizes) ? data.sizes : [] });
        if (data.stockChanged) router.refresh();
      })
      // Unknown: the buttons still work, and signing in is asked for if it's needed
      .catch(() => {
        if (live) setWaiting({ signedIn: true, sizes: [] });
      });
    return () => {
      live = false;
    };
  }, [waiting, url, router]);

  async function toggle(size: string) {
    if (!waiting || busy) return;
    const on = waiting.sizes.includes(size);
    setBusy(size);
    setMessage(null);
    const { status, data } = await sendJson<{ sizes: string[] }>(url, on ? "DELETE" : "POST", { size });
    setBusy(null);
    if (status === 200 || status === 201) {
      setWaiting({ signedIn: true, sizes: Array.isArray(data.sizes) ? data.sizes : [] });
      setMessage({ kind: "done", text: on ? `Size ${size} is off your list.` : `Done: you're on the list for size ${size}.` });
      return;
    }
    if (status === 401) {
      setWaiting({ signedIn: false, sizes: [] });
      return;
    }
    setMessage({ kind: "error", text: data.error ?? GENERIC_ERROR });
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-3 inline-flex cursor-pointer items-center gap-1.5 text-sm font-bold text-brand underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <Bell className="size-4" aria-hidden="true" />
        Size sold out? Get an email when it&apos;s back
      </button>
    );
  }

  return (
    <div className="mt-4 rounded-xl border border-dashed border-primary/40 p-4">
      <p className="flex items-center gap-2 text-sm font-bold">
        <Bell className="size-4 text-brand" aria-hidden="true" />
        Email me when it&apos;s back
      </p>
      {waiting && !waiting.signedIn ? (
        <p className="mt-1 text-sm text-muted-foreground">
          <Link href={`/login?next=${encodeURIComponent(pathname ?? "/")}`} className="font-bold text-brand underline underline-offset-4">
            Sign in
          </Link>{" "}
          to get an email when a sold-out size is back.
        </p>
      ) : (
        <>
          <p className="mt-1 text-sm text-muted-foreground">
            {sizes.length === 1
              ? `We'll email you once when size ${sizes[0]} is back.`
              : "Choose your sizes. We'll email you once when each is back."}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {sizes.map((size) => {
              const on = waiting?.sizes.includes(size) ?? false;
              return (
                <button
                  key={size}
                  type="button"
                  aria-pressed={on}
                  aria-label={`Email me when size ${size} is back`}
                  disabled={!waiting || busy !== null}
                  onClick={() => toggle(size)}
                  className={`${chipClass} ${on ? "border-primary bg-primary text-primary-foreground" : "border-primary/50 text-foreground hover:border-primary"}`}
                >
                  {on ? <BellRing className="size-4" aria-hidden="true" /> : <Bell className="size-4" aria-hidden="true" />}
                  {busy === size ? "…" : size}
                </button>
              );
            })}
          </div>
        </>
      )}
      <p role="status" className="text-sm text-muted-foreground empty:hidden [&:not(:empty)]:mt-2">
        {message?.kind === "done" ? message.text : ""}
      </p>
      {message?.kind === "error" && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {message.text}
        </p>
      )}
    </div>
  );
}
