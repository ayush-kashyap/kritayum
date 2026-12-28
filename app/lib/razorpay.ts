import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

// Online payments go through Razorpay: its checkout window offers UPI, cards, net banking and
// wallets. Set up in .env.local with the keys from Razorpay's dashboard (Account & Settings › API
// keys): RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET, test keys while trying it out. For payments to
// be recorded even when the customer closes the page before it confirms, add a webhook there too,
// to https://<your site>/api/payments/razorpay for the order.paid event, with its secret in
// RAZORPAY_WEBHOOK_SECRET. Without the keys, checkout offers cash on delivery only.

const API = "https://api.razorpay.com/v1";
// Razorpay answers in well under this; past it, the customer is told to try again
const TIMEOUT_MS = 15_000;

function keys() {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  return keyId && keySecret ? { keyId, keySecret } : null;
}

// Whether customers can pay online
export function onlinePaymentsEnabled() {
  return keys() !== null;
}

// The key the checkout window is opened with. It's meant to be public; the secret never leaves the server.
export function razorpayKeyId() {
  const found = keys();
  if (!found) throw new Error("Razorpay isn't set up: RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are needed");
  return found.keyId;
}

export class RazorpayError extends Error {}

async function call<T>(path: string, init: { method?: string; body?: object } = {}): Promise<T> {
  const found = keys();
  if (!found) throw new RazorpayError("Razorpay isn't set up");
  let response: Response;
  try {
    response = await fetch(`${API}${path}`, {
      method: init.method ?? "GET",
      headers: {
        authorization: `Basic ${Buffer.from(`${found.keyId}:${found.keySecret}`).toString("base64")}`,
        ...(init.body ? { "content-type": "application/json" } : {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (error) {
    throw new RazorpayError(`Couldn't reach Razorpay: ${error instanceof Error ? error.message : String(error)}`);
  }
  const data = (await response.json().catch(() => null)) as (T & { error?: { description?: string } }) | null;
  if (!response.ok || !data) {
    throw new RazorpayError(`Razorpay answered ${response.status}: ${data?.error?.description ?? "no details"}`);
  }
  return data;
}

type RazorpayOrder = { id: string; amount: number; currency: string; status: "created" | "attempted" | "paid" };

// Razorpay's order for an amount in rupees, which the checkout window then collects. The receipt
// is the shop's order number, shown in Razorpay's dashboard.
export function createRazorpayOrder({ rupees, receipt }: { rupees: number; receipt: string }) {
  return call<RazorpayOrder>("/orders", {
    method: "POST",
    // In paise
    body: { amount: Math.round(rupees * 100), currency: "INR", receipt },
  });
}

// The payment made for a Razorpay order, once it's paid; null while it isn't
export async function paidPaymentFor(razorpayOrderId: string) {
  const order = await call<RazorpayOrder>(`/orders/${encodeURIComponent(razorpayOrderId)}`);
  if (order.status !== "paid") return null;
  const { items } = await call<{ items: { id: string; status: string }[] }>(
    `/orders/${encodeURIComponent(razorpayOrderId)}/payments`,
  );
  return items.find((payment) => payment.status === "captured")?.id ?? null;
}

type RazorpayRefund = { id: string; status: "pending" | "processed" | "failed" };

// Sends money back for a payment: amount in rupees, or the whole payment when left out. Razorpay
// refunds only captured payments; one only authorised goes back by itself.
export function refundPayment(paymentId: string, { rupees, notes }: { rupees?: number; notes?: Record<string, string> } = {}) {
  return call<RazorpayRefund>(`/payments/${encodeURIComponent(paymentId)}/refund`, {
    method: "POST",
    body: { ...(rupees !== undefined ? { amount: Math.round(rupees * 100) } : {}), speed: "normal", ...(notes ? { notes } : {}) },
  });
}

function sameSignature(expected: string, given: unknown) {
  if (typeof given !== "string") return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Whether the checkout window's answer really came from Razorpay: it signs the order and payment
// with the key secret, which only Razorpay and this server know
export function isGenuinePayment({ razorpayOrderId, paymentId, signature }: { razorpayOrderId: string; paymentId: string; signature: unknown }) {
  const found = keys();
  if (!found) return false;
  const expected = createHmac("sha256", found.keySecret).update(`${razorpayOrderId}|${paymentId}`).digest("hex");
  return sameSignature(expected, signature);
}

// Whether a webhook message really came from Razorpay: it signs the message with the webhook's
// secret. False when no webhook secret is set.
export function isGenuineWebhook(rawBody: string, signature: string | null) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
  if (!secret) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  return sameSignature(expected, signature);
}
