import "server-only";
import { headers } from "next/headers";
import { after } from "next/server";
import type { Types } from "mongoose";
import { requireDatabase } from "@/app/lib/db";
import {
  renderCancellationNoticeEmail,
  renderOrderPlacedEmail,
  renderRequestEmail,
  renderRequestNoticeEmail,
  type EmailOrder,
  type EmailOrderItem,
  type EmailRequest,
} from "@/app/lib/emails/order-email";
import { sendEmail } from "@/app/lib/mail";
import { CANCEL_REASONS, isCancelReason, ORDER_STATUS_NAMES, type PlacedStatus } from "@/app/lib/order-rules";
import type { ProductReturns } from "@/app/lib/product-view";
import { ORDERS_EMAIL } from "@/app/lib/site";
import { OrderModel, type Order } from "@/app/models/order";
import { UserModel } from "@/app/models/user";

// The emails about orders, sent from the orders inbox, so customers' replies reach the people who
// look after orders. The email service must let the shop send from it: with Resend, kritayum.in is
// verified, which covers every address there.
const ORDERS_FROM = `Kritayum <${ORDERS_EMAIL}>`;

// The site's address, for the links in emails: SITE_URL when it's set (like https://kritayum.in),
// otherwise the address this request came to. null when neither is known: the email then has no link.
async function siteOrigin() {
  const configured = process.env.SITE_URL?.trim().replace(/\/+$/, "");
  if (configured) return configured;
  try {
    const list = await headers();
    const host = list.get("host");
    if (!host) return null;
    const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
    const protocol = list.get("x-forwarded-proto")?.split(",")[0].trim() || (local ? "http" : "https");
    return `${protocol}://${host}`;
  } catch {
    return null;
  }
}

const orderUrl = (origin: string | null, number: string) => (origin ? `${origin}/account/orders/${number}` : null);

type OrderRecord = Order & { _id: Types.ObjectId; createdAt: Date };

function emailItem(item: Order["items"][number]): EmailOrderItem {
  return {
    name: item.name,
    colour: item.colour ?? null,
    image: item.image ?? null,
    size: item.size,
    quantity: item.quantity,
    price: item.price,
    mrp: item.mrp,
  };
}

function emailOrder(order: OrderRecord): EmailOrder {
  return {
    number: order.number,
    placedAt: order.createdAt,
    paymentMethod: order.payment.method,
    items: order.items.map(emailItem),
    address: {
      fullName: order.address.fullName,
      phone: order.address.phone,
      line1: order.address.line1,
      line2: order.address.line2 ?? null,
      landmark: order.address.landmark ?? null,
      city: order.address.city,
      state: order.address.state,
      pincode: order.address.pincode,
    },
    totalMrp: order.totalMrp,
    discount: order.discount,
    delivery: order.delivery,
    shippingWaived: order.shippingWaived ?? 0,
    total: order.total,
  };
}

// Emails the customer their order, once it's placed, and notes when it went. Sent once: an order
// already emailed is skipped, and the same order number never sends twice through Resend in a day.
export async function emailOrderPlaced(orderId: Types.ObjectId | string, origin: string | null) {
  await requireDatabase();
  const order = await OrderModel.findById(orderId).lean<OrderRecord>();
  if (!order || order.status === "awaiting-payment" || order.status === "cancelled" || order.confirmationEmailedAt) return;
  const customer = await UserModel.findById(order.user, { name: 1, email: 1 }).lean();
  // An account deleted in the meantime has no one to write to
  if (!customer?.email) return;
  const email = renderOrderPlacedEmail({
    order: emailOrder(order),
    name: customer.name,
    orderUrl: orderUrl(origin, order.number),
    ordersEmail: ORDERS_EMAIL,
  });
  await sendEmail({ from: ORDERS_FROM, to: customer.email, ...email }, `order-placed-${order.number}`);
  await OrderModel.updateOne({ _id: order._id }, { $set: { confirmationEmailedAt: new Date() } });
}

// Emails the customer their order once this response is sent, so placing it doesn't wait for the
// email, and an email that fails doesn't undo the order: it's logged, and the order has no
// confirmationEmailedAt.
export async function emailOrderPlacedLater(order: { _id: Types.ObjectId; number: string }) {
  const origin = await siteOrigin();
  after(async () => {
    try {
      await emailOrderPlaced(order._id, origin);
    } catch (error) {
      console.error(`Couldn't email the confirmation for order ${order.number}:`, error);
    }
  });
}

// Emails a return or replacement request, once this response is sent: to the customer, to say it
// arrived, and to the orders inbox, so someone takes it from there. Failures are logged.
export async function emailRequestLater({ order, item, request, returns, customer }: {
  order: OrderRecord;
  item: Order["items"][number];
  request: EmailRequest;
  returns: ProductReturns | null;
  customer: { name: string | null; email: string };
}) {
  const origin = await siteOrigin();
  const key = `request-${order.number}-${String(item.product)}-${item.size}`;
  const shown = { item: emailItem(item), request, returns };
  after(async () => {
    const sent = await Promise.allSettled([
      sendEmail(
        {
          from: ORDERS_FROM,
          to: customer.email,
          ...renderRequestEmail({
            orderNumber: order.number,
            ...shown,
            name: customer.name,
            orderUrl: orderUrl(origin, order.number),
            ordersEmail: ORDERS_EMAIL,
          }),
        },
        `${key}-customer`,
      ),
      sendEmail(
        { from: ORDERS_FROM, to: ORDERS_EMAIL, replyTo: customer.email, ...renderRequestNoticeEmail({ order: emailOrder(order), ...shown, customer }) },
        `${key}-shop`,
      ),
    ]);
    const [toCustomer, toShop] = sent;
    if (toCustomer.status === "rejected") console.error(`Couldn't email the customer about the request on order ${order.number}:`, toCustomer.reason);
    if (toShop.status === "rejected") console.error(`Couldn't email ${ORDERS_EMAIL} about the request on order ${order.number}:`, toShop.reason);
  });
}

// Tells the orders inbox, once this response is sent, that a customer cancelled. Failures are logged.
export async function emailCancellationLater({ order, cancellation, refund, customer }: {
  order: OrderRecord;
  cancellation: { reason?: string; charge: number; statusBefore: PlacedStatus };
  refund: { amount: number } | null;
  customer: { name: string | null; email: string };
}) {
  const reason = cancellation.reason && isCancelReason(cancellation.reason) ? CANCEL_REASONS[cancellation.reason] : null;
  const email = renderCancellationNoticeEmail({
    order: emailOrder(order),
    statusBefore: ORDER_STATUS_NAMES[cancellation.statusBefore],
    reason,
    charge: cancellation.charge,
    refund: refund?.amount ?? null,
    customer,
  });
  after(async () => {
    try {
      await sendEmail({ from: ORDERS_FROM, to: ORDERS_EMAIL, replyTo: customer.email, ...email }, `cancelled-${order.number}`);
    } catch (error) {
      console.error(`Couldn't email ${ORDERS_EMAIL} that order ${order.number} was cancelled:`, error);
    }
  });
}
