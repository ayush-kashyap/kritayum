// The emails about orders: to the customer when their order is placed and when they ask for a
// return or replacement, and to the shop's orders inbox about that request. Dressed like the sign-in
// code email (login-code-email.ts): the cream page, the card with the logo, the Georgia heading.
// Plain functions with nothing server-only, so they're easy to check.

import { formatRupees } from "../cart-rules";
import {
  formatOrderDate,
  PAYMENT_METHOD_NAMES,
  REQUEST_KIND_NAMES,
  REQUEST_REASONS,
  type PaymentMethod,
  type RequestKind,
  type RequestReason,
} from "../order-rules";
import { returnSummary, type ProductReturns } from "../product-view";

// The template's colours (login-code-email.ts)
const PAGE = "#f8f2e8";
const CARD = "#f0e6d9";
const LINE = "#d9c3aa";
const INK = "#282321";
const MUTED = "#8a7869";
const BROWN = "#5b4035";
const SERIF = "Georgia,'Iowan Old Style',serif";
const SANS = "Arial,sans-serif";
const LOGO = "https://res.cloudinary.com/dsubn3ekx/image/upload/w_400/v1797310667/logo_tzwha7.png";

const HTML_ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
// Names, addresses and notes are typed by customers, so they're escaped before going into the HTML
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (character) => HTML_ESCAPES[character]);

// "Asha Rao" → "Asha"; unknown → "there", as the sign-in email greets new customers
const firstName = (name: string | null) => name?.trim().split(/\s+/)[0] || "there";

export type EmailOrderItem = {
  name: string;
  colour: string | null;
  // A photo address the shop shows, or null
  image: string | null;
  size: string;
  quantity: number;
  // Per piece, in rupees
  price: number;
  mrp: number;
};

export type EmailOrderAddress = {
  fullName: string;
  phone: string;
  line1: string;
  line2: string | null;
  landmark: string | null;
  city: string;
  state: string;
  pincode: string;
};

export type EmailOrder = {
  number: string;
  placedAt: Date;
  paymentMethod: PaymentMethod;
  items: EmailOrderItem[];
  address: EmailOrderAddress;
  totalMrp: number;
  discount: number;
  delivery: number;
  // Shipping fees waived on the customer's first order
  shippingWaived: number;
  total: number;
};

export type EmailRequest = {
  kind: RequestKind;
  quantity: number;
  reason: RequestReason;
  details: string;
  newSize: string | null;
};

type Rendered = { subject: string; html: string; text: string };

const TEXT = `font-family:${SERIF};font-size:15px;line-height:24px;color:${INK};`;
const SMALL = `font-family:${SANS};font-size:13px;line-height:20px;color:${MUTED};`;

function paragraph(html: string) {
  return `<p style="margin:0 0 16px;${TEXT}">${html}</p>`;
}

function subheading(text: string) {
  return `<h2 style="margin:28px 0 12px;font-family:${SANS};font-size:11px;letter-spacing:2px;font-weight:600;color:${BROWN};">${escapeHtml(text.toUpperCase())}</h2>`;
}

function button(label: string, url: string) {
  return `<table cellpadding="0" cellspacing="0" border="0" role="presentation" style="margin:8px auto 8px;">
  <tr>
    <td style="border-radius:8px;background-color:${BROWN};">
      <a href="${escapeHtml(url)}" style="display:inline-block;padding:14px 28px;font-family:${SANS};font-size:14px;font-weight:bold;letter-spacing:0.5px;color:${PAGE};text-decoration:none;border-radius:8px;">${escapeHtml(label)}</a>
    </td>
  </tr>
</table>`;
}

// Rows of a label and a value, like the order page's price details. The last can be the total.
function rows(entries: [string, string][], { total = false } = {}) {
  return `<table width="100%" cellpadding="0" cellspacing="0" border="0" role="presentation">
${entries
  .map(([label, value], index) => {
    const isTotal = total && index === entries.length - 1;
    const style = isTotal
      ? `padding:12px 0 0;border-top:1px solid ${LINE};font-family:${SERIF};font-size:16px;font-weight:bold;color:${INK};`
      : `padding:0 0 8px;font-family:${SERIF};font-size:14px;color:${INK};`;
    return `  <tr>
    <td style="${style}${isTotal ? "" : `color:${MUTED};`}">${escapeHtml(label)}</td>
    <td align="right" style="${style}">${escapeHtml(value)}</td>
  </tr>`;
  })
  .join("\n")}
</table>`;
}

const itemLine = (item: EmailOrderItem) =>
  [item.colour, `Size ${item.size}`, `Qty ${item.quantity}`].filter(Boolean).join(" · ");

// Each item in a table of its own, so one with a photo doesn't push the others' words aside
function itemRows(items: EmailOrderItem[]) {
  return items
    .map(
      (item) => `<table width="100%" cellpadding="0" cellspacing="0" border="0" role="presentation" style="margin:0 0 16px;">
  <tr>
    ${
      item.image
        ? `<td width="70" valign="top" style="width:70px;padding:0 14px 0 0;"><img src="${escapeHtml(item.image)}" alt="" width="56" style="display:block;width:56px;height:auto;border-radius:6px;border:0;"></td>`
        : ""
    }
    <td valign="top">
      <p style="margin:0;font-family:${SERIF};font-size:15px;font-weight:bold;color:${INK};">${escapeHtml(item.name)}</p>
      <p style="margin:2px 0 0;${SMALL}">${escapeHtml(itemLine(item))}</p>
    </td>
    <td valign="top" align="right" style="padding:0 0 0 12px;font-family:${SERIF};font-size:15px;color:${INK};white-space:nowrap;">${formatRupees(item.price * item.quantity)}</td>
  </tr>
</table>`,
    )
    .join("\n");
}

// +919876543210 as "+91 98765 43210", as the order page shows it
function formatPhone(phone: string) {
  const match = phone.match(/^\+91(\d{5})(\d{5})$/);
  return match ? `+91 ${match[1]} ${match[2]}` : phone;
}

function addressLines(address: EmailOrderAddress) {
  return [
    address.fullName,
    address.line1,
    address.line2,
    `${address.city}, ${address.state} ${address.pincode}`,
    address.landmark ? `Landmark: ${address.landmark}` : null,
    `Phone: ${formatPhone(address.phone)}`,
  ].filter((line): line is string => Boolean(line));
}

// The page around the email's words: the logo, the heading and the footer
function layout({ title, preview, heading, body, footer }: { title: string; preview: string; heading: string; body: string; footer: string }) {
  const year = new Date().getFullYear();
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="light only">
  <meta name="supported-color-schemes" content="light only">
  <title>${escapeHtml(title)}</title>
  <style>
    :root { color-scheme: light only; supported-color-schemes: light only; }
  </style>
</head>
<body style="margin:0;padding:0;background-color:${PAGE};font-family:${SERIF};color:${INK};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeHtml(preview)}${"&#847;&zwnj;&nbsp;".repeat(40)}</div>
<table width="100%" cellpadding="0" cellspacing="0" border="0" role="presentation" style="background-color:${PAGE};padding:40px 16px;">
  <tr>
    <td align="center">
      <table width="100%" cellpadding="0" cellspacing="0" border="0" role="presentation"
        style="max-width:520px;background-color:${CARD};border:1px solid ${LINE};border-radius:12px;">
        <tr>
          <td align="center" style="padding:36px 24px 24px;">
            <img src="${LOGO}" alt="Kritayum" width="200"
              style="display:block;width:200px;height:auto;border:0;outline:none;text-decoration:none;">
          </td>
        </tr>
        <tr>
          <td align="center" style="padding:20px 32px 8px;">
            <h1 style="font-family:${SERIF};font-size:30px;font-weight:400;line-height:1.3;color:${INK};margin:0;">${escapeHtml(heading)}</h1>
          </td>
        </tr>
        <tr>
          <td style="padding:24px 32px 24px;">
${body}
          </td>
        </tr>
        <tr>
          <td align="center" style="padding:24px 20px;border-top:1px solid ${LINE};">
            <p style="font-family:${SANS};font-size:11px;line-height:20px;color:${MUTED};margin:0;">
              ${footer}
              <br><br>
              &copy; ${year} Kritayum. All rights reserved.
            </p>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>
`;
}

const replyFooter = (ordersEmail: string) =>
  `Questions about your order? Reply to this email, or write to <a href="mailto:${escapeHtml(ordersEmail)}" style="color:${MUTED};text-decoration:underline;">${escapeHtml(ordersEmail)}</a>.`;

// To the customer, once their order is placed: paid on delivery, or paid online. orderUrl is its page,
// or null when the site's address isn't known (then there's no button).
export function renderOrderPlacedEmail({ order, name, orderUrl, ordersEmail }: {
  order: EmailOrder;
  name: string | null;
  orderUrl: string | null;
  ordersEmail: string;
}): Rendered {
  const greeting = firstName(name);
  const cod = order.paymentMethod === "cod";
  const subject = `Your Kritayum order ${order.number} is placed`;
  const intro = `Thank you for shopping with Kritayum. Your order ${order.number} is placed, and we're getting it ready.`;
  const payment = cod
    ? `Pay ${formatRupees(order.total)} in cash when it arrives.`
    : `We've received your payment of ${formatRupees(order.total)}.`;
  const prices: [string, string][] = [
    ["Total MRP", formatRupees(order.totalMrp)],
    ...(order.discount > 0 ? [["Discount on MRP", `−${formatRupees(order.discount)}`] as [string, string]] : []),
    ["Shipping fee", order.shippingWaived > 0 ? "Free on your first order" : order.delivery === 0 ? "Free" : formatRupees(order.delivery)],
    [cod ? "To pay on delivery" : "Total paid", formatRupees(order.total)],
  ];
  const address = addressLines(order.address);
  const count = order.items.reduce((total, item) => total + item.quantity, 0);
  const itemsHeading = `${count} ${count === 1 ? "item" : "items"}`;

  const body = [
    paragraph(`Hello ${escapeHtml(greeting)},`),
    paragraph(escapeHtml(intro)),
    paragraph(`<strong>${escapeHtml(payment)}</strong>`),
    subheading(itemsHeading),
    itemRows(order.items),
    subheading("Payment"),
    `<p style="margin:0 0 12px;${TEXT}">${escapeHtml(PAYMENT_METHOD_NAMES[order.paymentMethod])}</p>`,
    rows(prices, { total: true }),
    subheading("Delivery address"),
    `<p style="margin:0 0 8px;${TEXT}">${address.map(escapeHtml).join("<br>")}</p>`,
    orderUrl ? `<div style="padding-top:20px;">${button("View your order", orderUrl)}</div>` : "",
  ].join("\n");

  const text = [
    "Your order is placed.",
    `Hello ${greeting},`,
    intro,
    payment,
    `${itemsHeading.toUpperCase()}\n${order.items
      .map((item) => `- ${item.name} (${itemLine(item)}): ${formatRupees(item.price * item.quantity)}`)
      .join("\n")}`,
    `PAYMENT\n${PAYMENT_METHOD_NAMES[order.paymentMethod]}\n${prices.map(([label, value]) => `${label}: ${value}`).join("\n")}`,
    `DELIVERY ADDRESS\n${address.join("\n")}`,
    orderUrl ? `View your order: ${orderUrl}` : null,
    "—",
    `Questions about your order? Reply to this email, or write to ${ordersEmail}.`,
    `© ${new Date().getFullYear()} Kritayum`,
  ]
    .filter(Boolean)
    .join("\n\n");

  return {
    subject,
    html: layout({ title: subject, preview: `${intro} ${payment}`, heading: "Your order is placed.", body, footer: replyFooter(ordersEmail) }),
    text: `${text}\n`,
  };
}

const kindWord = (kind: RequestKind) => (kind === "return" ? "return" : "replacement");

// The request's details, as rows
function requestRows(item: EmailOrderItem, request: EmailRequest): [string, string][] {
  return [
    ["Item", `${item.name}${item.colour ? `, ${item.colour}` : ""}`],
    ["Size bought", item.size],
    ["Pieces", `${request.quantity} of ${item.quantity}`],
    ...(request.kind === "replace" && request.newSize ? [["Size wanted", request.newSize] as [string, string]] : []),
    ["Reason", REQUEST_REASONS[request.reason]],
  ];
}

// To the customer, once they've asked to return or replace an item
export function renderRequestEmail({ orderNumber, item, request, returns, name, orderUrl, ordersEmail }: {
  orderNumber: string;
  item: EmailOrderItem;
  request: EmailRequest;
  // The product's return policy when it was ordered
  returns: ProductReturns | null;
  name: string | null;
  orderUrl: string | null;
  ordersEmail: string;
}): Rendered {
  const greeting = firstName(name);
  const word = kindWord(request.kind);
  const subject = `We've received your ${word} request for order ${orderNumber}`;
  const intro = `We've received your request for a ${word} of ${item.name} from order ${orderNumber}. We'll be in touch by email about what happens next.`;
  const details = requestRows(item, request);
  const policy = returns ? returnSummary(returns).text : null;
  const conditions = returns?.note ? `Conditions: ${returns.note}` : null;

  const body = [
    paragraph(`Hello ${escapeHtml(greeting)},`),
    paragraph(escapeHtml(intro)),
    subheading(`${REQUEST_KIND_NAMES[request.kind]} request`),
    rows(details),
    request.details ? `<p style="margin:8px 0 0;${TEXT}"><span style="color:${MUTED};">Your note:</span> ${escapeHtml(request.details)}</p>` : "",
    policy ? `<p style="margin:20px 0 0;${SMALL}">${escapeHtml([policy, conditions].filter(Boolean).join(" "))}</p>` : "",
    orderUrl ? `<div style="padding-top:24px;">${button("View your order", orderUrl)}</div>` : "",
  ].join("\n");

  const text = [
    `${REQUEST_KIND_NAMES[request.kind]} requested.`,
    `Hello ${greeting},`,
    intro,
    `${REQUEST_KIND_NAMES[request.kind].toUpperCase()} REQUEST\n${details.map(([label, value]) => `${label}: ${value}`).join("\n")}${
      request.details ? `\nYour note: ${request.details}` : ""
    }`,
    policy ? [policy, conditions].filter(Boolean).join(" ") : null,
    orderUrl ? `View your order: ${orderUrl}` : null,
    "—",
    `Questions about your order? Reply to this email, or write to ${ordersEmail}.`,
    `© ${new Date().getFullYear()} Kritayum`,
  ]
    .filter(Boolean)
    .join("\n\n");

  return {
    subject,
    html: layout({
      title: subject,
      preview: intro,
      heading: `${REQUEST_KIND_NAMES[request.kind]} requested.`,
      body,
      footer: replyFooter(ordersEmail),
    }),
    text: `${text}\n`,
  };
}

// To the shop's orders inbox, so someone picks the request up. Replying goes to the customer.
export function renderRequestNoticeEmail({ order, item, request, returns, customer }: {
  order: EmailOrder;
  item: EmailOrderItem;
  request: EmailRequest;
  returns: ProductReturns | null;
  customer: { name: string | null; email: string };
}): Rendered {
  const word = REQUEST_KIND_NAMES[request.kind];
  const subject = `${word} request: ${order.number} · ${item.name} (${item.size}) × ${request.quantity}`;
  const details: [string, string][] = [
    ["Order", order.number],
    ["Placed on", formatOrderDate(order.placedAt.toISOString())],
    ["Payment", `${PAYMENT_METHOD_NAMES[order.paymentMethod]}, ${formatRupees(order.total)}`],
    ...requestRows(item, request),
    ["Price paid", `${formatRupees(item.price)} each`],
    ["Policy when ordered", returns ? returnSummary(returns).title + (returns.note ? `. ${returns.note}` : "") : "None chosen"],
    ["Customer", customer.name ?? "Unknown"],
    ["Email", customer.email],
  ];
  const address = addressLines(order.address);

  const body = [
    paragraph(escapeHtml(`${customer.name ?? "A customer"} asked for a ${kindWord(request.kind)}. Reply to this email to answer them.`)),
    rows(details),
    request.details ? `<p style="margin:8px 0 0;${TEXT}"><span style="color:${MUTED};">Their note:</span> ${escapeHtml(request.details)}</p>` : "",
    subheading("Delivery address"),
    `<p style="margin:0;${TEXT}">${address.map(escapeHtml).join("<br>")}</p>`,
  ].join("\n");

  const text = [
    `${customer.name ?? "A customer"} asked for a ${kindWord(request.kind)}. Reply to this email to answer them.`,
    details.map(([label, value]) => `${label}: ${value}`).join("\n"),
    request.details ? `Their note: ${request.details}` : null,
    `DELIVERY ADDRESS\n${address.join("\n")}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  return {
    subject,
    html: layout({ title: subject, preview: subject, heading: `${word} request`, body, footer: "Sent by the Kritayum shop when a customer asks for a return or replacement." }),
    text: `${text}\n`,
  };
}

// To the shop's orders inbox when a customer cancels, so an order already packed or on its way is
// stopped. Replying goes to the customer.
export function renderCancellationNoticeEmail({ order, statusBefore, reason, charge, refund, customer }: {
  order: EmailOrder;
  // Where it was, like "Shipped"
  statusBefore: string;
  // In the customer's words, or null
  reason: string | null;
  charge: number;
  // Owed back, for orders paid online; null otherwise
  refund: number | null;
  customer: { name: string | null; email: string };
}): Rendered {
  const subject = `Cancelled: ${order.number} (was ${statusBefore})`;
  const details: [string, string][] = [
    ["Order", order.number],
    ["Was", statusBefore],
    ["Placed on", formatOrderDate(order.placedAt.toISOString())],
    ["Payment", `${PAYMENT_METHOD_NAMES[order.paymentMethod]}, ${formatRupees(order.total)}`],
    ...(charge > 0 ? [["Cancellation charge", formatRupees(charge)] as [string, string]] : []),
    ...(refund !== null ? [["Refund due", formatRupees(refund)] as [string, string]] : []),
    ["Reason", reason ?? "Not given"],
    ["Customer", customer.name ?? "Unknown"],
    ["Email", customer.email],
  ];
  const intro = `${customer.name ?? "A customer"} cancelled order ${order.number}.${
    statusBefore === "Placed" ? "" : " It was already on its way here, so stop it from going out."
  }${refund !== null ? ` Refund ${formatRupees(refund)} in Razorpay, then mark it refunded in the admin panel.` : ""}`;
  const items = order.items.map((item) => `${item.name} (${itemLine(item)})`);

  const body = [
    paragraph(escapeHtml(intro)),
    rows(details),
    subheading("Items"),
    `<p style="margin:0;${TEXT}">${items.map(escapeHtml).join("<br>")}</p>`,
  ].join("\n");
  const text = [intro, details.map(([label, value]) => `${label}: ${value}`).join("\n"), `ITEMS\n${items.join("\n")}`].join("\n\n");
  return {
    subject,
    html: layout({ title: subject, preview: intro, heading: "Order cancelled", body, footer: "Sent by the Kritayum shop when a customer cancels an order." }),
    text: `${text}\n`,
  };
}
