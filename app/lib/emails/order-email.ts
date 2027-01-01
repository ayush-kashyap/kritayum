// The emails about orders: to the customer when their order is placed, ships, is out for delivery,
// is delivered or is cancelled by the shop, and when they ask for a return or replacement; to the
// shop's support inbox about that request and about cancellations; and the owners' alerts about new
// orders and sign-ups (sent through owner-alerts.ts). Dressed like the sign-in
// code email (login-code-email.ts): the cream page, the card with the logo, the Georgia heading.
// Plain functions with nothing server-only, so they're easy to check.

import { formatRupees } from "../cart-rules";
import {
  formatOrderDate,
  PAYMENT_METHOD_NAMES,
  REQUEST_KIND_NAMES,
  REQUEST_REASONS,
  requestTitle,
  type PaymentMethod,
  type RequestKind,
  type RequestReason,
} from "../order-rules";
import { returnSummary, type ProductReturns } from "../product-view";
import { ROLES, type StaffRole } from "../staff-roles";
import { LOW_STOCK } from "../stock";

// The template's colours (login-code-email.ts)
const PAGE = "#f8f2e8";
const CARD = "#f0e6d9";
const LINE = "#d9c3aa";
const INK = "#282321";
export const MUTED = "#8a7869";
const BROWN = "#5b4035";
const SERIF = "Georgia,'Iowan Old Style',serif";
const SANS = "Arial,sans-serif";
const LOGO = "https://res.cloudinary.com/dsubn3ekx/image/upload/w_400/v1797310667/logo_tzwha7.png";

const HTML_ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
// Names, addresses and notes are typed by customers, so they're escaped before going into the HTML
export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (character) => HTML_ESCAPES[character]);

// "Asha Rao" → "Asha"; unknown → "there", as the sign-in email greets new customers
export const firstName = (name: string | null) => name?.trim().split(/\s+/)[0] || "there";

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
  // For a custom print, where it's printed, like "Front + Back"; null for a plain piece
  printedOn: string | null;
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
  // The coupon used, and what it took off; null when none
  coupon: { code: string; discount: number } | null;
  total: number;
};

export type EmailRequest = {
  kind: RequestKind;
  quantity: number;
  reason: RequestReason;
  details: string;
  newSize: string | null;
};

export type Rendered = { subject: string; html: string; text: string };

export const TEXT = `font-family:${SERIF};font-size:15px;line-height:24px;color:${INK};`;
export const SMALL = `font-family:${SANS};font-size:13px;line-height:20px;color:${MUTED};`;

export function paragraph(html: string) {
  return `<p style="margin:0 0 16px;${TEXT}">${html}</p>`;
}

function subheading(text: string) {
  return `<h2 style="margin:28px 0 12px;font-family:${SANS};font-size:11px;letter-spacing:2px;font-weight:600;color:${BROWN};">${escapeHtml(text.toUpperCase())}</h2>`;
}

export function button(label: string, url: string) {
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
  [item.colour, `Size ${item.size}`, `Qty ${item.quantity}`, item.printedOn && `Your print: ${item.printedOn}`].filter(Boolean).join(" · ");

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
export function layout({ title, preview, heading, body, footer }: { title: string; preview: string; heading: string; body: string; footer: string }) {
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

const replyFooter = (supportEmail: string) =>
  `Questions about your order? Reply to this email, or write to <a href="mailto:${escapeHtml(supportEmail)}" style="color:${MUTED};text-decoration:underline;">${escapeHtml(supportEmail)}</a>.`;

// To the customer, once their order is placed: paid on delivery, or paid online. orderUrl is its page,
// or null when the site's address isn't known (then there's no button).
export function renderOrderPlacedEmail({ order, name, orderUrl, supportEmail }: {
  order: EmailOrder;
  name: string | null;
  orderUrl: string | null;
  supportEmail: string;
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
    ...(order.coupon ? [[`Coupon (${order.coupon.code})`, `−${formatRupees(order.coupon.discount)}`] as [string, string]] : []),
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
    `Questions about your order? Reply to this email, or write to ${supportEmail}.`,
    `© ${new Date().getFullYear()} Kritayum`,
  ]
    .filter(Boolean)
    .join("\n\n");

  return {
    subject,
    html: layout({ title: subject, preview: `${intro} ${payment}`, heading: "Your order is placed.", body, footer: replyFooter(supportEmail) }),
    text: `${text}\n`,
  };
}

const kindWord = (kind: RequestKind) => (kind === "return" ? "return" : "replacement");

// The request's details, as rows
function requestRows(item: EmailOrderItem, request: EmailRequest): [string, string][] {
  return [
    ["Item", `${item.name}${item.colour ? `, ${item.colour}` : ""}`],
    ["Size bought", item.size],
    ...(item.printedOn ? [["Custom print", item.printedOn] as [string, string]] : []),
    ["Pieces", `${request.quantity} of ${item.quantity}`],
    ...(request.kind === "replace" && request.newSize ? [["Size wanted", request.newSize] as [string, string]] : []),
    ["Reason", REQUEST_REASONS[request.reason]],
  ];
}

// To the customer, once they've asked to return or replace an item
export function renderRequestEmail({ orderNumber, item, request, returns, name, orderUrl, supportEmail }: {
  orderNumber: string;
  item: EmailOrderItem;
  request: EmailRequest;
  // The product's return policy when it was ordered
  returns: ProductReturns | null;
  name: string | null;
  orderUrl: string | null;
  supportEmail: string;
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
    `Questions about your order? Reply to this email, or write to ${supportEmail}.`,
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
      footer: replyFooter(supportEmail),
    }),
    text: `${text}\n`,
  };
}

// To the customer when the shop moves their return or replacement request on: approved, declined, or
// completed (a return refunded, or a replacement sent), with the shop's note
export function renderRequestUpdateEmail({ orderNumber, item, kind, status, note, refund, name, orderUrl, supportEmail }: {
  orderNumber: string;
  item: EmailOrderItem;
  kind: RequestKind;
  status: "approved" | "declined" | "completed";
  note: string;
  // For a completed return: the money coming back, in rupees
  refund: number | null;
  name: string | null;
  orderUrl: string | null;
  supportEmail: string;
}): Rendered {
  const greeting = firstName(name);
  const word = kindWord(kind);
  const heading = `${requestTitle(kind, status)}.`;
  const subject = `${requestTitle(kind, status)}: ${item.name}, order ${orderNumber}`;
  const intro =
    status === "approved"
      ? `Your ${word} request for ${item.name} from order ${orderNumber} is approved. We'll be in touch about sending it back.`
      : status === "declined"
        ? `Your ${word} request for ${item.name} from order ${orderNumber} was declined.`
        : kind === "return"
          ? `We've received ${item.name} back from order ${orderNumber}.${refund ? ` ${formatRupees(refund)} is on its way back to you.` : ""}`
          : `Your replacement for ${item.name} from order ${orderNumber} is on its way.`;
  const body = [
    paragraph(`Hello ${escapeHtml(greeting)},`),
    paragraph(escapeHtml(intro)),
    note ? `<p style="margin:8px 0 0;${TEXT}"><span style="color:${MUTED};">Note from us:</span> ${escapeHtml(note)}</p>` : "",
    orderUrl ? `<div style="padding-top:24px;">${button("View your order", orderUrl)}</div>` : "",
  ].join("\n");
  const text = [
    heading,
    `Hello ${greeting},`,
    intro,
    note ? `Note from us: ${note}` : null,
    orderUrl ? `View your order: ${orderUrl}` : null,
    "—",
    `Questions about your order? Reply to this email, or write to ${supportEmail}.`,
    `© ${new Date().getFullYear()} Kritayum`,
  ]
    .filter(Boolean)
    .join("\n\n");
  return {
    subject,
    html: layout({ title: subject, preview: intro, heading, body, footer: replyFooter(supportEmail) }),
    text: `${text}\n`,
  };
}

// To the shop's support inbox, so someone picks the request up. Replying goes to the customer.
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

// To the shop's support inbox when a customer cancels, so an order already packed or on its way is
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

// To a customer who asked to hear when a sold-out size was back. productUrl is its page, or null when
// the site's address isn't known (then there's no button). left: how many there are now; null when
// the shop doesn't count them.
export function renderBackInStockEmail({ product, size, left, name, productUrl, supportEmail }: {
  product: { name: string; colour: string | null; image: string | null; price: number };
  size: string;
  left: number | null;
  name: string | null;
  productUrl: string | null;
  supportEmail: string;
}): Rendered {
  const subject = `Back in stock: ${product.name}, size ${size}`;
  const greeting = `Hi ${firstName(name)},`;
  const intro = `${product.name} is back in size ${size}, as you asked.`;
  const hurry =
    left !== null && left <= LOW_STOCK
      ? `Only ${left} left, so order soon if you'd like it.`
      : "Sizes can sell out again quickly, so order soon if you'd like it.";
  const line = [product.colour, `Size ${size}`].filter(Boolean).join(" · ");
  const productBlock = `<table width="100%" cellpadding="0" cellspacing="0" border="0" role="presentation" style="margin:0 0 16px;">
  <tr>
    ${
      product.image
        ? `<td width="70" valign="top" style="width:70px;padding:0 14px 0 0;"><img src="${escapeHtml(product.image)}" alt="" width="56" style="display:block;width:56px;height:auto;border-radius:6px;border:0;"></td>`
        : ""
    }
    <td valign="top">
      <p style="margin:0;font-family:${SERIF};font-size:15px;font-weight:bold;color:${INK};">${escapeHtml(product.name)}</p>
      <p style="margin:2px 0 0;${SMALL}">${escapeHtml(line)}</p>
    </td>
    <td valign="top" align="right" style="padding:0 0 0 12px;font-family:${SERIF};font-size:15px;color:${INK};white-space:nowrap;">${formatRupees(product.price)}</td>
  </tr>
</table>`;
  const body = [
    paragraph(escapeHtml(greeting)),
    paragraph(escapeHtml(intro)),
    productBlock,
    paragraph(escapeHtml(hurry)),
    productUrl ? button("Shop it now", productUrl) : "",
  ].join("\n");
  const text = [greeting, intro, `${product.name} (${line}): ${formatRupees(product.price)}`, hurry, productUrl ? `Shop it now: ${productUrl}` : null]
    .filter(Boolean)
    .join("\n\n");
  const footer = `You asked us to email you when this size was back, and this is the only email about it. Questions? Write to <a href="mailto:${escapeHtml(supportEmail)}" style="color:${MUTED};text-decoration:underline;">${escapeHtml(supportEmail)}</a>.`;
  return { subject, html: layout({ title: subject, preview: intro, heading: "It's back in stock", body, footer }), text: `${text}\n` };
}

// When something happened, in India's time, like "26 Dec 2026, 3:40 pm"
const alertTime = (at: Date) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(at);

const ownerItemLine = (item: EmailOrderItem) =>
  [item.colour, `Size ${item.size}`, `Qty ${item.quantity}`, item.printedOn && `Custom print: ${item.printedOn}`].filter(Boolean).join(" · ");

// To the owners when an order is placed: paid online, or to be paid on delivery. adminUrl is its page
// in the admin panel, or null when the site's address isn't known (then there's no button). Replying
// goes to the customer.
export function renderOrderAlertEmail({ order, customer, adminUrl }: {
  order: EmailOrder;
  // null when the account was deleted in the meantime
  customer: { name: string | null; email: string } | null;
  adminUrl: string | null;
}): Rendered {
  const count = countHeading(order.items);
  const subject = `New order ${order.number} · ${formatRupees(order.total)} · ${PAYMENT_METHOD_NAMES[order.paymentMethod]}`;
  const printed = order.items.some((item) => item.printedOn);
  const intro = `${customer?.name ?? order.address.fullName} placed order ${order.number}: ${count}, ${formatRupees(order.total)}, ${
    order.paymentMethod === "cod" ? "to be paid on delivery" : "paid online"
  }.${printed ? " It has a custom print." : ""}`;
  const details: [string, string][] = [
    ["Order", order.number],
    ["Placed", alertTime(order.placedAt)],
    ["Payment", `${PAYMENT_METHOD_NAMES[order.paymentMethod]}, ${formatRupees(order.total)}`],
    ...(order.coupon ? [["Coupon", `${order.coupon.code} (−${formatRupees(order.coupon.discount)})`] as [string, string]] : []),
    ["Customer", customer?.name ?? (customer ? "No name" : "Account deleted")],
    ...(customer ? [["Email", customer.email] as [string, string]] : []),
  ];
  const items = order.items.map((item) => `${item.name} (${ownerItemLine(item)}): ${formatRupees(item.price * item.quantity)}`);
  const address = addressLines(order.address);

  const body = [
    paragraph(escapeHtml(intro)),
    rows(details),
    subheading(count),
    `<p style="margin:0;${TEXT}">${items.map(escapeHtml).join("<br>")}</p>`,
    subheading("Delivery address"),
    `<p style="margin:0 0 16px;${TEXT}">${address.map(escapeHtml).join("<br>")}</p>`,
    adminUrl ? button("Open the order", adminUrl) : "",
  ].join("\n");
  const text = [
    intro,
    details.map(([label, value]) => `${label}: ${value}`).join("\n"),
    `${count.toUpperCase()}\n${items.join("\n")}`,
    `DELIVERY ADDRESS\n${address.join("\n")}`,
    adminUrl ? `Open the order: ${adminUrl}` : null,
  ]
    .filter(Boolean)
    .join("\n\n");
  return {
    subject,
    html: layout({ title: subject, preview: intro, heading: "New order", body, footer: "Sent to the Kritayum owners when an order is placed." }),
    text: `${text}\n`,
  };
}

// To the owners when someone creates an account: a customer, or someone with a role in the admin
// panel (access: their role, or the one a team invitation waiting for them gives). Replying goes to them.
export function renderSignUpAlertEmail({
  name,
  email,
  joinedAt,
  access,
}: {
  name: string;
  email: string;
  joinedAt: Date;
  access: { role: StaffRole; invited: boolean } | null;
}): Rendered {
  const role = access ? ROLES[access.role].label : null;
  const accessText = access && (access.invited ? `Invited as ${role}` : role);
  const subject = accessText ? `Team sign-up: ${name} (${accessText})` : `New customer: ${name}`;
  const intro = !access
    ? `${name} created an account.`
    : access.invited
      ? `${name} created an account. They've been invited to the team as ${role}.`
      : `${name} created an account. They have ${role} access to the admin panel.`;
  const details: [string, string][] = [
    ["Name", name],
    ["Email", email],
    ...(accessText ? [["Panel access", accessText] as [string, string]] : []),
    ["Joined", alertTime(joinedAt)],
  ];
  const body = [paragraph(escapeHtml(intro)), rows(details)].join("\n");
  const text = [intro, details.map(([label, value]) => `${label}: ${value}`).join("\n")].join("\n\n");
  const heading = access ? "Team sign-up" : "New customer";
  return {
    subject,
    html: layout({ title: subject, preview: intro, heading, body, footer: "Sent to the Kritayum owners when someone creates an account." }),
    text: `${text}\n`,
  };
}

export type EmailShipment = { courier: string | null; trackingNumber: string | null; trackingUrl: string | null };

// The courier and tracking number as rows, with the button to follow the parcel; "" when none
function trackingBlock(shipment: EmailShipment | null) {
  if (!shipment) return { html: "", text: null };
  const entries: [string, string][] = [
    ...(shipment.courier ? [["Courier", shipment.courier] as [string, string]] : []),
    ...(shipment.trackingNumber ? [["Tracking number", shipment.trackingNumber] as [string, string]] : []),
  ];
  const html = [
    subheading("Tracking"),
    entries.length > 0 ? rows(entries) : "",
    shipment.trackingUrl ? `<div style="padding-top:12px;">${button("Track your parcel", shipment.trackingUrl)}</div>` : "",
  ].join("\n");
  const text = [
    "TRACKING",
    ...entries.map(([label, value]) => `${label}: ${value}`),
    shipment.trackingUrl ? `Track your parcel: ${shipment.trackingUrl}` : null,
  ]
    .filter(Boolean)
    .join("\n");
  return { html, text };
}

const itemsText = (items: EmailOrderItem[]) =>
  items.map((item) => `- ${item.name} (${itemLine(item)}): ${formatRupees(item.price * item.quantity)}`).join("\n");

const countHeading = (items: EmailOrderItem[]) => {
  const count = items.reduce((total, item) => total + item.quantity, 0);
  return `${count} ${count === 1 ? "item" : "items"}`;
};

// One email to the customer as their order moves on: the words differ, the dress is the same
function stepEmail({ subject, heading, greeting, lines, sections, orderUrl, supportEmail }: {
  subject: string;
  heading: string;
  greeting: string;
  // Paragraphs of plain text; one starting with ** is in bold
  lines: (string | null)[];
  // Further blocks, as HTML and as text
  sections: { html: string; text: string | null }[];
  orderUrl: string | null;
  supportEmail: string;
}): Rendered {
  const shown = lines.filter((line): line is string => Boolean(line));
  const plain = (line: string) => line.replace(/^\*\*/, "");
  const body = [
    paragraph(`Hello ${escapeHtml(greeting)},`),
    ...shown.map((line) => paragraph(line.startsWith("**") ? `<strong>${escapeHtml(plain(line))}</strong>` : escapeHtml(line))),
    ...sections.map((section) => section.html),
    orderUrl ? `<div style="padding-top:20px;">${button("View your order", orderUrl)}</div>` : "",
  ].join("\n");
  const text = [
    heading,
    `Hello ${greeting},`,
    ...shown.map(plain),
    ...sections.map((section) => section.text),
    orderUrl ? `View your order: ${orderUrl}` : null,
    "—",
    `Questions about your order? Reply to this email, or write to ${supportEmail}.`,
    `© ${new Date().getFullYear()} Kritayum`,
  ]
    .filter(Boolean)
    .join("\n\n");
  return {
    subject,
    html: layout({ title: subject, preview: shown.map(plain).join(" "), heading, body, footer: replyFooter(supportEmail) }),
    text: `${text}\n`,
  };
}

const itemsSection = (items: EmailOrderItem[]) => ({
  html: `${subheading(countHeading(items))}\n${itemRows(items)}`,
  text: `${countHeading(items).toUpperCase()}\n${itemsText(items)}`,
});

const addressSection = (title: string, address: EmailOrderAddress) => ({
  html: `${subheading(title)}\n<p style="margin:0 0 8px;${TEXT}">${addressLines(address).map(escapeHtml).join("<br>")}</p>`,
  text: `${title.toUpperCase()}\n${addressLines(address).join("\n")}`,
});

// To the customer when the shop marks their order shipped. deliveryEstimate is the shop's usual
// delivery time, like "3–7 days", or null when it hasn't said.
export function renderShippedEmail({ order, name, orderUrl, supportEmail, shipment, deliveryEstimate }: {
  order: EmailOrder;
  name: string | null;
  orderUrl: string | null;
  supportEmail: string;
  shipment: EmailShipment | null;
  deliveryEstimate: string | null;
}): Rendered {
  const courier = shipment?.courier;
  return stepEmail({
    subject: `Your Kritayum order ${order.number} has shipped`,
    heading: "Your order is on its way.",
    greeting: firstName(name),
    lines: [
      `Good news: your order ${order.number} has shipped${courier ? ` with ${courier}` : ""}.${
        deliveryEstimate ? ` It usually arrives within ${deliveryEstimate}.` : ""
      }`,
      order.paymentMethod === "cod" ? `**Keep ${formatRupees(order.total)} ready to pay in cash when it arrives.` : null,
      shipment ? null : "We'll email you again when it's out for delivery.",
    ],
    sections: [trackingBlock(shipment), itemsSection(order.items), addressSection("Delivering to", order.address)],
    orderUrl,
    supportEmail,
  });
}

// To the customer when the shop adds or changes the courier details of an order already on its way
export function renderTrackingEmail({ order, name, orderUrl, supportEmail, shipment }: {
  order: EmailOrder;
  name: string | null;
  orderUrl: string | null;
  supportEmail: string;
  shipment: EmailShipment;
}): Rendered {
  return stepEmail({
    subject: `Tracking details for your Kritayum order ${order.number}`,
    heading: "Your tracking details.",
    greeting: firstName(name),
    lines: [`Here's how to follow your order ${order.number}, which is on its way to you.`],
    sections: [trackingBlock(shipment)],
    orderUrl,
    supportEmail,
  });
}

// To the customer when their order is out for delivery
export function renderOutForDeliveryEmail({ order, name, orderUrl, supportEmail, shipment }: {
  order: EmailOrder;
  name: string | null;
  orderUrl: string | null;
  supportEmail: string;
  shipment: EmailShipment | null;
}): Rendered {
  return stepEmail({
    subject: `Your Kritayum order ${order.number} is out for delivery`,
    heading: "Arriving today.",
    greeting: firstName(name),
    lines: [
      `Your order ${order.number} is out for delivery and should reach you today.`,
      order.paymentMethod === "cod"
        ? `**Please keep ${formatRupees(order.total)} ready to pay in cash.`
        : "It's already paid for, so there's nothing to pay.",
    ],
    sections: [trackingBlock(shipment), addressSection("Delivering to", order.address)],
    orderUrl,
    supportEmail,
  });
}

// To the customer once their order is delivered. returns says what they can send back: null when
// nothing can go back; until is the last day when every item that can shares it, else null.
export function renderDeliveredEmail({ order, name, orderUrl, supportEmail, returns }: {
  order: EmailOrder;
  name: string | null;
  orderUrl: string | null;
  supportEmail: string;
  returns: { until: string | null } | null;
}): Rendered {
  const where = orderUrl ? "from your order's page" : "from My orders on our website";
  return stepEmail({
    subject: `Your Kritayum order ${order.number} was delivered`,
    heading: "Delivered.",
    greeting: firstName(name),
    lines: [
      `Your order ${order.number} was delivered. We hope you love it.`,
      returns
        ? returns.until
          ? `Something not right? You can ask for a return or replacement ${where} until ${returns.until}.`
          : `Something not right? You can ask for a return or replacement ${where}: each item shows whether it can go back, and until when.`
        : null,
    ],
    sections: [itemsSection(order.items)],
    orderUrl,
    supportEmail,
  });
}

// To the customer when the shop cancels their order. reason is the shop's own words, or null;
// refundWithin is how long refunds usually take, like "7 days", or null when the shop hasn't said.
export function renderShopCancelledEmail({ order, name, orderUrl, supportEmail, reason, refundWithin }: {
  order: EmailOrder;
  name: string | null;
  orderUrl: string | null;
  supportEmail: string;
  reason: string | null;
  refundWithin: string | null;
}): Rendered {
  const paid = order.paymentMethod === "online" && order.total > 0;
  return stepEmail({
    subject: `Your Kritayum order ${order.number} was cancelled`,
    heading: "Your order was cancelled.",
    greeting: firstName(name),
    lines: [
      `We're sorry: we've had to cancel your order ${order.number}.`,
      reason ? `Why: ${reason}` : null,
      paid
        ? `**We'll refund the full ${formatRupees(order.total)} to the way you paid${refundWithin ? `, usually within ${refundWithin}` : ""}.`
        : order.paymentMethod === "cod"
          ? "**It was to be paid on delivery, so there's nothing to pay and nothing to refund."
          : null,
    ],
    sections: [itemsSection(order.items)],
    orderUrl,
    supportEmail,
  });
}

// To the customer who cancelled their order: what they'll be charged or refunded
export function renderCustomerCancelledEmail({ order, name, orderUrl, supportEmail, charge, refund, refundWithin }: {
  order: EmailOrder;
  name: string | null;
  orderUrl: string | null;
  supportEmail: string;
  charge: number;
  refund: number | null;
  refundWithin: string | null;
}): Rendered {
  return stepEmail({
    subject: `You cancelled your Kritayum order ${order.number}`,
    heading: "Your order is cancelled.",
    greeting: firstName(name),
    lines: [
      `You cancelled your order ${order.number}.`,
      charge > 0 ? `It had already shipped, so a cancellation charge of ${formatRupees(charge)} applies.` : null,
      refund
        ? `**We'll refund ${formatRupees(refund)} to the way you paid${refundWithin ? `, usually within ${refundWithin}` : ""}.`
        : order.paymentMethod === "cod"
          ? "**It was to be paid on delivery, so there's nothing to pay."
          : null,
    ],
    sections: [itemsSection(order.items)],
    orderUrl,
    supportEmail,
  });
}

// To the customer when the shop sends a refund: through Razorpay, or some other way. what: the
// item it's for, for a return.
export function renderRefundSentEmail({ orderNumber, amount, viaRazorpay, what, name, orderUrl, supportEmail }: {
  orderNumber: string;
  amount: number;
  viaRazorpay: boolean;
  what: string | null;
  name: string | null;
  orderUrl: string | null;
  supportEmail: string;
}): Rendered {
  const forWhat = what ? `for the return of ${what} from order ${orderNumber}` : `for order ${orderNumber}`;
  return stepEmail({
    subject: `Your refund for Kritayum order ${orderNumber}`,
    heading: "Your refund is on its way.",
    greeting: firstName(name),
    lines: [
      viaRazorpay
        ? `**We've refunded ${formatRupees(amount)} ${forWhat} to the way you paid.`
        : `**We've sent you ${formatRupees(amount)} ${forWhat}.`,
      viaRazorpay ? "It can take a few working days to show in your account." : null,
    ],
    sections: [],
    orderUrl,
    supportEmail,
  });
}
