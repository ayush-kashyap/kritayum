"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition, type FormEvent, type RefObject } from "react";
import { Check, TicketPercent, X } from "lucide-react";
import { secondaryButtonClass, textButtonClass } from "@/app/components/forms/styles";
import { GENERIC_ERROR, sendJson } from "@/app/lib/api-client";
import { formatRupees } from "@/app/lib/cart-rules";
import type { CartCoupon, CouponOffer } from "@/app/lib/coupon-rules";

const COUPON_API = "/api/cart/coupon";

// The code as a coupon looks: on a dashed outline, like a ticket
function CodeBadge({ code }: { code: string }) {
  return (
    <span className="inline-flex rounded-md border border-dashed border-primary px-2 py-0.5 font-mono text-sm font-bold tracking-wider text-brand">
      {code}
    </span>
  );
}

// The coupons the shop offers, in a window over the page, each with what it would take off this cart
function OffersDialog({ windowRef, offers, applied, signedIn, loginHref, busyCode, error, onApply, onClose }: {
  windowRef: RefObject<HTMLDialogElement | null>;
  offers: CouponOffer[];
  applied: string | null;
  signedIn: boolean;
  loginHref: string;
  // The code being applied now, if any
  busyCode: string | null;
  error: string | null;
  onApply: (code: string) => void;
  onClose: () => void;
}) {
  const titleId = useId();

  useEffect(() => {
    const dialog = windowRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, [windowRef]);

  return (
    <dialog
      ref={windowRef}
      aria-labelledby={titleId}
      onClose={onClose}
      className="m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-lg overflow-y-auto overscroll-contain rounded-2xl border bg-background p-0 text-foreground shadow-xl backdrop:bg-black/50"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b bg-background px-5 py-4 sm:px-6">
        <h2 id={titleId} className="text-xl font-bold text-brand">
          Offers for you
        </h2>
        <button
          type="button"
          className="-mr-2 flex cursor-pointer rounded-full p-2 hover:bg-primary/5"
          aria-label="Close"
          onClick={() => windowRef.current?.close()}
        >
          <X aria-hidden="true" />
        </button>
      </div>
      {error && (
        <p role="alert" className="mx-5 mt-5 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive sm:mx-6">
          {error}
        </p>
      )}
      <ul className="space-y-3 px-5 py-5 sm:px-6">
        {offers.map((offer) => {
          const isApplied = offer.code === applied;
          return (
            <li key={offer.code} className={`rounded-xl border p-4 ${isApplied ? "border-primary bg-primary/5" : ""}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <CodeBadge code={offer.code} />
                  <p className="mt-2 font-bold text-foreground">{offer.summary}</p>
                  {offer.description && <p className="mt-0.5 text-sm text-foreground/80">{offer.description}</p>}
                </div>
                {isApplied ? (
                  <span className="inline-flex items-center gap-1 text-sm font-bold text-brand">
                    <Check className="size-4" aria-hidden="true" />
                    Applied
                  </span>
                ) : signedIn ? (
                  <button
                    type="button"
                    className={`${secondaryButtonClass} h-10 px-4 text-sm`}
                    disabled={offer.discount === null || busyCode !== null}
                    aria-label={`Apply ${offer.code}`}
                    onClick={() => onApply(offer.code)}
                  >
                    {busyCode === offer.code ? "Applying…" : "Apply"}
                  </button>
                ) : null}
              </div>
              {offer.discount !== null ? (
                <p className="mt-2 text-sm font-bold text-brand">You save {formatRupees(offer.discount)} on this cart</p>
              ) : (
                offer.message && <p className="mt-2 text-sm text-muted-foreground">{offer.message}</p>
              )}
              {offer.terms.length > 0 && (
                <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
                  {offer.terms.map((term) => (
                    <li key={term}>{term}</li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      {!signedIn && (
        <p className="border-t px-5 py-4 text-sm sm:px-6">
          <Link href={loginHref} className="font-bold text-brand underline underline-offset-4">
            Sign in
          </Link>{" "}
          to apply a coupon.
        </p>
      )}
    </dialog>
  );
}

// The cart's coupon: a box to enter a code, the coupon applied with what it saves (or why it can't
// be used now), and the shop's offers to pick from. Guests are asked to sign in first.
export default function CouponBox({ signedIn, coupon, offers, loginHref }: {
  signedIn: boolean;
  coupon: CartCoupon | null;
  offers: CouponOffer[];
  loginHref: string;
}) {
  const router = useRouter();
  const inputId = useId();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  // The code being applied, or "remove"
  const [busy, setBusy] = useState<string | null>(null);
  const [refreshing, startTransition] = useTransition();
  const [showOffers, setShowOffers] = useState(false);
  const offersRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // Set when the coupon is removed: the code field takes the focus once the page shows it again, so
  // keyboard users aren't left on a button that's gone
  const focusField = useRef(false);
  useEffect(() => {
    if (coupon || !focusField.current) return;
    focusField.current = false;
    inputRef.current?.focus();
  }, [coupon]);
  const working = busy !== null || refreshing;

  async function apply(next: string) {
    if (working) return;
    setBusy(next);
    setError(null);
    setNotice("");
    const { status, data } = await sendJson<{ coupon: CartCoupon }>(COUPON_API, "POST", { code: next });
    setBusy(null);
    if (status === 200 && data.coupon) {
      setCode("");
      // Closed rather than taken away, so the focus goes back to the button that opened it
      offersRef.current?.close();
      setNotice(`${data.coupon.code} applied. You save ${formatRupees(data.coupon.discount)}.`);
      startTransition(() => router.refresh());
      return;
    }
    setError(data.error ?? GENERIC_ERROR);
    if (data.reason === "signed-out") startTransition(() => router.refresh());
  }

  async function remove() {
    if (working) return;
    setBusy("remove");
    setError(null);
    setNotice("");
    const { status, data } = await sendJson(COUPON_API, "DELETE");
    setBusy(null);
    if (status === 200) {
      setNotice("Coupon removed.");
      focusField.current = true;
      startTransition(() => router.refresh());
      return;
    }
    setError(data.error ?? GENERIC_ERROR);
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!code.trim()) {
      setError("Enter a coupon code.");
      document.getElementById(inputId)?.focus();
      return;
    }
    void apply(code);
  }

  const offersButton = offers.length > 0 && (
    <button
      type="button"
      className={`${textButtonClass} mt-3 text-sm font-bold`}
      onClick={() => {
        setError(null);
        setShowOffers(true);
      }}
    >
      {offers.length === 1 ? "See 1 offer" : `See ${offers.length} offers`}
    </button>
  );

  return (
    <div className="border-b pb-5">
      <h3 className="flex items-center gap-2 font-bold text-foreground">
        <TicketPercent className="size-5 text-brand" aria-hidden="true" />
        Coupon
      </h3>

      {!signedIn ? (
        <p className="mt-2 text-sm text-muted-foreground">
          <Link href={loginHref} className="font-bold text-brand underline underline-offset-4">
            Sign in
          </Link>{" "}
          to apply a coupon.
        </p>
      ) : coupon ? (
        <div className={`mt-3 rounded-xl border p-3 ${coupon.problem ? "border-dashed" : "border-primary bg-primary/5"}`}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <CodeBadge code={coupon.code} />
              {coupon.summary && <p className="mt-1.5 text-sm text-foreground">{coupon.summary}</p>}
            </div>
            <button
              type="button"
              className={`${textButtonClass} shrink-0 text-sm font-bold`}
              disabled={working}
              aria-label={`Remove coupon ${coupon.code}`}
              onClick={() => void remove()}
            >
              {busy === "remove" ? "Removing…" : "Remove"}
            </button>
          </div>
          {coupon.problem ? (
            <p className="mt-2 text-sm text-destructive">Can&apos;t be used now: {coupon.problem}</p>
          ) : (
            <p className="mt-2 text-sm font-bold text-brand">You save {formatRupees(coupon.discount)}</p>
          )}
          {coupon.note && <p className="mt-1 text-sm text-muted-foreground">{coupon.note}</p>}
        </div>
      ) : (
        <form onSubmit={onSubmit} noValidate className="mt-3 flex gap-2">
          <label htmlFor={inputId} className="sr-only">
            Coupon code
          </label>
          <input
            ref={inputRef}
            id={inputId}
            value={code}
            maxLength={30}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="Enter coupon code"
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${inputId}-error` : undefined}
            onChange={(event) => {
              setCode(event.target.value);
              setError(null);
            }}
            className="h-11 min-w-0 flex-1 rounded-xl border border-primary/50 bg-transparent px-3 font-mono text-base tracking-wider uppercase placeholder:font-serif placeholder:tracking-normal placeholder:normal-case placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-ring/60 focus:outline-none aria-invalid:border-destructive"
          />
          <button type="submit" className={`${secondaryButtonClass} h-11 px-4 text-sm`} disabled={working}>
            {busy !== null && busy !== "remove" ? "Applying…" : "Apply"}
          </button>
        </form>
      )}

      {error && !showOffers && (
        <p id={`${inputId}-error`} role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
      {/* For screen readers: the box above already shows the change */}
      <p role="status" className="sr-only">
        {refreshing ? "" : notice}
      </p>
      {offersButton}

      {showOffers && (
        <OffersDialog
          windowRef={offersRef}
          offers={offers}
          applied={coupon && !coupon.problem ? coupon.code : null}
          signedIn={signedIn}
          loginHref={loginHref}
          busyCode={busy !== null && busy !== "remove" ? busy : null}
          error={error}
          onApply={(next) => void apply(next)}
          onClose={() => {
            setShowOffers(false);
            setError(null);
          }}
        />
      )}
    </div>
  );
}
