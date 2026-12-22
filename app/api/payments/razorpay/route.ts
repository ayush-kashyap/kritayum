import { isDatabaseUnavailable } from "@/app/lib/db";
import { markOrderPaid } from "@/app/lib/orders";
import { isGenuineWebhook } from "@/app/lib/razorpay";

// Razorpay's webhook: tells the shop about payments, including ones whose customer closed the page
// before it could confirm. Set up in Razorpay's dashboard for the order.paid event (see
// app/lib/razorpay.ts). Every message is signed with the webhook's secret; unsigned ones are refused.
// Razorpay sends a message again until it's answered with a 2xx, so a database outage answers 503.

type PaymentEvent = {
  event?: string;
  payload?: { payment?: { entity?: { id?: unknown; order_id?: unknown; status?: unknown } } };
};

export async function POST(request: Request) {
  const rawBody = await request.text();
  if (!isGenuineWebhook(rawBody, request.headers.get("x-razorpay-signature"))) {
    return Response.json({ error: "Not signed by Razorpay" }, { status: 401 });
  }

  let message: PaymentEvent;
  try {
    message = JSON.parse(rawBody) as PaymentEvent;
  } catch {
    return Response.json({ error: "Not JSON" }, { status: 400 });
  }

  const payment = message.payload?.payment?.entity;
  const paid = message.event === "order.paid" || (message.event === "payment.captured" && payment?.status === "captured");
  if (!paid || typeof payment?.order_id !== "string" || typeof payment.id !== "string") {
    // Another event, or one about a payment not made through an order: nothing to do
    return Response.json({ status: "ignored" });
  }

  try {
    const order = await markOrderPaid(payment.order_id, payment.id);
    return Response.json({ status: order ? "recorded" : "unknown-order" });
  } catch (error) {
    if (isDatabaseUnavailable(error)) return Response.json({ error: "Try again later" }, { status: 503 });
    throw error;
  }
}
