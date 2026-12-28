"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Banknote, CreditCard, Palette, Plus, Shirt } from "lucide-react";
import { primaryButtonClass, textButtonClass } from "@/app/components/forms/styles";
import ShippingFee from "@/app/components/shipping-fee";
import { GENERIC_ERROR, sendJson } from "@/app/lib/api-client";
import type { Cart } from "@/app/lib/cart";
import { cartItemKey, formatRupees } from "@/app/lib/cart-rules";
import { printPlaces } from "@/app/lib/custom-print";
import { STOCK_HOLD_MINUTES, type PaymentMethod } from "@/app/lib/order-rules";
import { formatPhone } from "../account/account-ui";
import { AddressDialog } from "../account/addresses/address-book";
import type { Account } from "../account/load-account";
import { checkoutLayoutClass } from "./checkout-layout";

type Address = Account["addresses"][number];

// What the checkout API answers (see app/api/checkout/route.ts)
type CheckoutAnswer = {
  status: "placed" | "pay";
  number: string;
  payment?: { keyId: string; razorpayOrderId: string; amount: number; currency: string };
  prefill?: { name: string; email: string; contact: string };
};

// Razorpay's checkout window, loaded from Razorpay when the customer pays online
type RazorpayAnswer = { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string };
type RazorpayWindow = { open(): void };
type RazorpayOptions = {
  key: string;
  amount: number;
  currency: string;
  order_id: string;
  name: string;
  description: string;
  prefill?: { name?: string; email?: string; contact?: string };
  theme?: { color: string };
  handler: (answer: RazorpayAnswer) => void;
  modal?: { ondismiss?: () => void };
  // Seconds until the window closes by itself
  timeout?: number;
};

// The payment window closes a little before the order's hold on its pieces ends (see stock-holds.ts),
// so a payment isn't started after it
const PAYMENT_WINDOW_SECONDS = STOCK_HOLD_MINUTES * 60 - 30;

// Answers after which the page shows the cart and addresses as they are now, for a new order
const RELOAD_REASONS = new Set(["cart-changed", "address-gone", "empty-cart", "cancelled", "offers-used"]);
declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => RazorpayWindow;
  }
}

const RAZORPAY_SCRIPT = "https://checkout.razorpay.com/v1/checkout.js";

// Loads Razorpay's script the first time it's needed. False when it can't be loaded.
function loadRazorpay(): Promise<boolean> {
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = RAZORPAY_SCRIPT;
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => {
      script.remove();
      resolve(false);
    };
    document.body.appendChild(script);
  });
}

// The page the customer goes to once the order is placed
const placedPath = (number: string) => `/account/orders/${number}?placed=1`;

// The default address, or else the first
const startingAddress = (addresses: Address[]) => (addresses.find((address) => address.isDefault) ?? addresses[0])?.id ?? null;

// A choice drawn as a card: the radio button, a title and a line under it. The whole card picks it.
const choiceClass =
  "flex cursor-pointer items-start gap-3 rounded-xl border border-primary/30 p-4 hover:bg-primary/5 has-checked:border-primary has-checked:bg-primary/5 has-checked:ring-1 has-checked:ring-primary has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring has-disabled:cursor-not-allowed has-disabled:opacity-60 has-disabled:hover:bg-transparent";
const radioClass = "mt-1 size-4 shrink-0 accent-primary focus:outline-none";

function CheckoutSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="rounded-2xl border bg-card p-5 sm:p-6">
      <h2 id={id} className="text-xl font-bold text-brand">
        {title}
      </h2>
      {children}
    </section>
  );
}

function PriceRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-foreground">{value}</dd>
    </div>
  );
}

// The step after the cart: the customer picks where the order goes and how to pay, and places it.
// With cash on delivery the order is placed at once; paying online opens Razorpay's window, and the
// order is placed once Razorpay confirms the payment.
export default function CheckoutForm({ cart, account, onlinePayments, locationSearch }: {
  cart: Cart;
  account: Account;
  // Whether Razorpay is set up; without it, cash on delivery is the only way to pay
  onlinePayments: boolean;
  // Whether Google is set up for "Use current location" in the address window
  locationSearch: boolean;
}) {
  const router = useRouter();
  const [addresses, setAddresses] = useState(account.addresses);
  const [addressId, setAddressId] = useState(() => startingAddress(account.addresses));
  // A fresh list from the server, such as after the page is loaded again, replaces it
  const [shownAddresses, setShownAddresses] = useState(account.addresses);
  if (account.addresses !== shownAddresses) {
    setShownAddresses(account.addresses);
    setAddresses(account.addresses);
    if (!account.addresses.some((address) => address.id === addressId)) setAddressId(startingAddress(account.addresses));
  }
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  // Razorpay takes ₹1 or more, so an order a coupon makes free is placed without paying online
  const canPayOnline = onlinePayments && cart.total >= 1;
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<null | "placing" | "paying" | "confirming">(null);
  const [error, setError] = useState<string | null>(null);
  // Sent with the order, so pressing the button twice, or paying again after closing Razorpay's
  // window, comes back to the same order. A new choice of address or payment makes a new order.
  const checkoutKey = useRef<string | null>(null);
  // Tells the shop once that checkout was opened, for the admin panel's Insights. Nothing waits for it.
  const visitNoted = useRef(false);
  useEffect(() => {
    if (visitNoted.current) return;
    visitNoted.current = true;
    fetch("/api/checkout/visit", { method: "POST" }).catch(() => {});
  }, []);

  function choose(change: () => void) {
    change();
    checkoutKey.current = null;
    setError(null);
  }

  // The order is placed: on to its page, leaving busy set so the button can't be pressed again
  function showPlaced(number: string) {
    router.push(placedPath(number));
    router.refresh();
  }

  async function pay(answer: CheckoutAnswer) {
    const { payment, number } = answer;
    if (!payment) {
      setBusy(null);
      setError(GENERIC_ERROR);
      return;
    }
    setBusy("paying");
    if (!(await loadRazorpay()) || !window.Razorpay) {
      setBusy(null);
      setError("Couldn't open the payment window. Check your connection and try again, or choose cash on delivery.");
      return;
    }
    const razorpay = new window.Razorpay({
      key: payment.keyId,
      amount: payment.amount,
      currency: payment.currency,
      order_id: payment.razorpayOrderId,
      name: "Kritayum",
      description: `Order ${number}`,
      prefill: answer.prefill,
      // Mocha, the shop's brand colour
      theme: { color: "#5b4035" },
      timeout: PAYMENT_WINDOW_SECONDS,
      handler: (paid) => {
        setBusy("confirming");
        void sendJson(`/api/orders/${number}/payment`, "POST", {
          razorpayOrderId: paid.razorpay_order_id,
          paymentId: paid.razorpay_payment_id,
          signature: paid.razorpay_signature,
        }).then(({ status, data }) => {
          if (status === 200) {
            showPlaced(number);
            return;
          }
          setBusy(null);
          setError(data.error ?? GENERIC_ERROR);
          // Paid too late to keep: it's refunded, and checking out again starts a new order
          if (data.reason === "refunded") {
            checkoutKey.current = null;
            router.refresh();
          }
        });
      },
      modal: {
        ondismiss: () => {
          setBusy(null);
          setError(`Payment not finished. Your items are held for ${STOCK_HOLD_MINUTES} minutes: try again, or choose cash on delivery.`);
        },
      },
    });
    razorpay.open();
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!addressId) {
      setError(addresses.length === 0 ? "Add a delivery address first." : "Choose a delivery address.");
      return;
    }
    if (!method || (method === "online" && !canPayOnline)) {
      setError("Choose how you'd like to pay.");
      document.querySelector<HTMLInputElement>('input[name="payment-method"]:not(:disabled)')?.focus();
      return;
    }
    setBusy("placing");
    setError(null);
    checkoutKey.current ??= crypto.randomUUID();
    const { status, data } = await sendJson<CheckoutAnswer>("/api/checkout", "POST", {
      addressId,
      paymentMethod: method,
      expectedTotal: cart.total,
      checkoutKey: checkoutKey.current,
    });

    if (status === 201 && data.status === "placed" && data.number) {
      showPlaced(data.number);
      return;
    }
    if (status === 201 && data.status === "pay" && data.number) {
      await pay(data as CheckoutAnswer);
      return;
    }
    setBusy(null);
    setError(data.error ?? GENERIC_ERROR);
    // The cart or the addresses changed: show them as they are now
    if (data.reason && RELOAD_REASONS.has(data.reason)) {
      checkoutKey.current = null;
      router.refresh();
    }
  }

  const buttonLabel =
    busy === "placing"
      ? "Placing your order…"
      : busy === "paying"
        ? "Waiting for payment…"
        : busy === "confirming"
          ? "Confirming your payment…"
          : method === "online" && canPayOnline
            ? `Pay ${formatRupees(cart.total)}`
            : "Place order";

  return (
    <>
      <form onSubmit={onSubmit} noValidate className={checkoutLayoutClass}>
        <div className="space-y-6">
          <CheckoutSection id="address-heading" title="Delivery address">
            {addresses.length === 0 ? (
              <div className="mt-4">
                <p className="text-muted-foreground">Add the address you&apos;d like this order delivered to.</p>
                <button type="button" className={`${primaryButtonClass} mt-4`} onClick={() => setAdding(true)}>
                  <Plus className="size-5" aria-hidden="true" />
                  Add an address
                </button>
              </div>
            ) : (
              <>
                <fieldset className="mt-4">
                  <legend className="sr-only">Deliver to</legend>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {addresses.map((address) => (
                      <label key={address.id} className={choiceClass}>
                        <input
                          type="radio"
                          name="address"
                          value={address.id}
                          checked={addressId === address.id}
                          onChange={() => choose(() => setAddressId(address.id))}
                          className={radioClass}
                        />
                        <span className="min-w-0">
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="font-bold wrap-break-word text-foreground">{address.fullName}</span>
                            {address.isDefault && (
                              <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-primary-foreground">
                                Default
                              </span>
                            )}
                          </span>
                          <span className="mt-1 block text-sm leading-relaxed wrap-break-word text-foreground/80">
                            {address.line1}
                            {address.line2 && `, ${address.line2}`}, {address.city}, {address.state} {address.pincode}
                          </span>
                          <span className="mt-1 block text-sm text-muted-foreground">Phone: {formatPhone(address.phone)}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <button type="button" className={`${textButtonClass} mt-4 inline-flex items-center gap-1.5 font-bold`} onClick={() => setAdding(true)}>
                  <Plus className="size-4" aria-hidden="true" />
                  Add a new address
                </button>
              </>
            )}
          </CheckoutSection>

          <CheckoutSection id="payment-heading" title="Payment method">
            <fieldset className="mt-4">
              <legend className="sr-only">Pay with</legend>
              <div className="space-y-3">
                <label className={choiceClass}>
                  <input
                    type="radio"
                    name="payment-method"
                    value="cod"
                    checked={method === "cod"}
                    onChange={() => choose(() => setMethod("cod"))}
                    className={radioClass}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="font-bold text-foreground">Cash on delivery</span>
                    <span className="mt-0.5 block text-sm text-muted-foreground">
                      Pay {formatRupees(cart.total)} when your order arrives.
                    </span>
                  </span>
                  <Banknote className="mt-0.5 size-6 shrink-0 text-brand" aria-hidden="true" />
                </label>
                <label className={choiceClass}>
                  <input
                    type="radio"
                    name="payment-method"
                    value="online"
                    checked={method === "online" && canPayOnline}
                    disabled={!canPayOnline}
                    aria-describedby="online-payment-note"
                    onChange={() => choose(() => setMethod("online"))}
                    className={radioClass}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="font-bold text-foreground">Pay online</span>
                    <span id="online-payment-note" className="mt-0.5 block text-sm text-muted-foreground">
                      {!onlinePayments
                        ? "UPI, cards, net banking and wallets. Not available yet."
                        : canPayOnline
                          ? "UPI, debit and credit cards, net banking and wallets, through Razorpay."
                          : "There's nothing to pay for this order."}
                    </span>
                  </span>
                  <CreditCard className="mt-0.5 size-6 shrink-0 text-brand" aria-hidden="true" />
                </label>
              </div>
            </fieldset>
          </CheckoutSection>
        </div>

        {/* Stays in view beside the form; on a short screen it scrolls by itself, so the button is never out of reach */}
        <section
          aria-labelledby="summary-heading"
          className="rounded-2xl border bg-card p-5 sm:p-6 lg:sticky lg:top-below-header lg:max-h-[calc(100dvh-var(--header-height,0px)-3rem)] lg:overflow-y-auto lg:overscroll-contain"
        >
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="summary-heading" className="text-lg font-bold text-brand">
              Order summary{" "}
              <span className="font-normal text-muted-foreground">
                ({cart.count} {cart.count === 1 ? "item" : "items"})
              </span>
            </h2>
            <Link href="/cart" className="text-sm font-bold text-brand underline underline-offset-4 hover:no-underline">
              Change
            </Link>
          </div>

          <ul className="mt-4 space-y-3">
            {cart.items.map((item) => (
              <li key={cartItemKey(item)} className="flex gap-3">
                <span className="relative aspect-3/4 w-14 shrink-0 self-start overflow-hidden rounded-lg bg-background">
                  {item.image ? (
                    <Image src={item.image} alt="" fill sizes="56px" className="object-cover" />
                  ) : (
                    <Shirt className="absolute inset-0 m-auto size-6 stroke-1 text-brand/40" aria-hidden="true" />
                  )}
                </span>
                <span className="min-w-0 flex-1 text-sm">
                  <span className="line-clamp-2 font-bold text-foreground">{item.name}</span>
                  <span className="mt-0.5 block text-muted-foreground">
                    Size {item.size} · Qty {item.quantity}
                  </span>
                  {item.design && (
                    <span className="mt-0.5 flex items-center gap-1 text-brand">
                      <Palette className="size-3.5 shrink-0" aria-hidden="true" />
                      Your print: {printPlaces(item.design.prints)}
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-sm font-bold text-foreground">{formatRupees(item.price * item.quantity)}</span>
              </li>
            ))}
          </ul>
          {cart.unavailable.length > 0 && (
            <p className="mt-3 text-sm text-muted-foreground">
              {cart.unavailable.length === 1 ? "One item in your cart can't" : `${cart.unavailable.length} items in your cart can't`} be
              bought any more, so {cart.unavailable.length === 1 ? "it isn't" : "they aren't"} in this order.
            </p>
          )}

          <dl className="mt-5 space-y-3 border-t pt-4">
            <PriceRow label="Total MRP" value={formatRupees(cart.totalMrp)} />
            {cart.discount > 0 && <PriceRow label="Discount on MRP" value={`−${formatRupees(cart.discount)}`} />}
            <PriceRow label="Shipping fee" value={<ShippingFee charged={cart.delivery} waived={cart.shippingWaived} />} />
            {cart.coupon && cart.coupon.discount > 0 && (
              <PriceRow label={`Coupon (${cart.coupon.code})`} value={`−${formatRupees(cart.coupon.discount)}`} />
            )}
            <div className="flex justify-between gap-4 border-t pt-4 text-lg font-bold text-foreground">
              <dt>Total amount</dt>
              <dd>{formatRupees(cart.total)}</dd>
            </div>
          </dl>
          <p className="mt-1 text-right text-xs text-muted-foreground">Inclusive of all taxes</p>
          {cart.coupon?.problem && (
            <p className="mt-3 rounded-xl border border-dashed px-4 py-3 text-sm text-foreground">
              Coupon {cart.coupon.code} isn&apos;t on this order: {cart.coupon.problem}{" "}
              <Link href="/cart" className="font-bold text-brand underline underline-offset-4">
                Change it in your cart
              </Link>
            </p>
          )}

          {error && (
            <p role="alert" className="mt-4 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
              {error}
            </p>
          )}

          <button type="submit" className={`${primaryButtonClass} mt-5 w-full`} disabled={busy !== null}>
            {buttonLabel}
          </button>
          <p className="mt-3 text-center text-xs leading-relaxed text-muted-foreground">
            By placing your order, you agree to our{" "}
            <Link href="/policies/terms" target="_blank" className="underline underline-offset-2 hover:text-brand">
              terms of use
            </Link>{" "}
            and{" "}
            <Link href="/policies/returns" target="_blank" className="underline underline-offset-2 hover:text-brand">
              returns policy
            </Link>
            .
          </p>
        </section>
      </form>

      {/* Outside the form: the window has a form of its own, and forms can't be nested */}
      {adding && (
        <AddressDialog
          address={null}
          isFirst={addresses.length === 0}
          prefill={{ name: account.name, phone: account.phone }}
          locationSearch={locationSearch}
          onClose={() => setAdding(false)}
          onSaved={(next) => {
            const added = next.find((address) => !addresses.some((known) => known.id === address.id));
            setAddresses(next);
            choose(() => setAddressId(added?.id ?? startingAddress(next)));
            setAdding(false);
            // The header's "Delivering to" is brought up to date too
            router.refresh();
          }}
        />
      )}
    </>
  );
}
