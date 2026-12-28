// How orders work, kept in one place. Shared with the browser, so it holds nothing private.

import type { DesignView } from "./custom-print";
import type { ProductReturns } from "./product-view";
import type { Shipment } from "./shipment";

// How a customer can pay: cash when the order arrives, or online when placing it (UPI, cards,
// net banking and wallets, through Razorpay's checkout)
export const PAYMENT_METHODS = ["cod", "online"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const isPaymentMethod = (value: unknown): value is PaymentMethod =>
  typeof value === "string" && (PAYMENT_METHODS as readonly string[]).includes(value);

// How an order's payment is named on its page and in the order list
export const PAYMENT_METHOD_NAMES: Record<PaymentMethod, string> = {
  cod: "Cash on delivery",
  online: "Paid online",
};

// Where an order is. Paying online, it waits for the payment and is placed once paid; with cash on
// delivery it's placed at once. Then the shop moves it along the steps in the admin panel, or it's
// cancelled. Customers never see orders still waiting for payment.
export const ORDER_STATUSES = ["awaiting-payment", "placed", "packed", "shipped", "out-for-delivery", "delivered", "cancelled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

// The steps of a placed order, in order
export const ORDER_STEPS = ["placed", "packed", "shipped", "out-for-delivery", "delivered"] as const;
export type OrderStep = (typeof ORDER_STEPS)[number];

export const isOrderStep = (value: unknown): value is OrderStep =>
  typeof value === "string" && (ORDER_STEPS as readonly string[]).includes(value);

// The statuses customers see: every order that was placed
export const PLACED_STATUSES = ["placed", "packed", "shipped", "out-for-delivery", "delivered", "cancelled"] as const;
export type PlacedStatus = (typeof PLACED_STATUSES)[number];

export const ORDER_STATUS_NAMES: Record<PlacedStatus, string> = {
  placed: "Placed",
  packed: "Packed",
  shipped: "Shipped",
  "out-for-delivery": "Out for delivery",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

// Where the date each step was reached is kept on an order (placed is when it was placed)
export const STEP_DATE_FIELDS = {
  packed: "packedAt",
  shipped: "shippedAt",
  "out-for-delivery": "outForDeliveryAt",
  delivered: "deliveredAt",
} as const satisfies Record<Exclude<OrderStep, "placed">, string>;

// On its way: cancelling now may cost a charge
const SHIPPED = new Set<string>(["shipped", "out-for-delivery"]);

// The delivery address can change, within the same PIN code, until the order is packed
export const canChangeAddress = (status: OrderStatus) => status === "placed";

// The default charge for cancelling an order paid online once it has shipped, in rupees. The admin
// panel changes it (see shop-settings.ts).
export const DEFAULT_CANCELLATION_CHARGE = 30;
export const MAX_CANCELLATION_CHARGE = 1000;

// Whether the customer can cancel the order now, and what it costs. Free until it ships. Once
// shipped, an order paid online can still be cancelled, less the charge, which comes out of the
// refund; cash on delivery can't be cancelled after shipping. Delivered and cancelled orders can't be.
export function cancellationFor(order: { status: OrderStatus; paymentMethod: PaymentMethod; total: number }, shippedCharge: number) {
  if (order.status === "placed" || order.status === "packed") return { allowed: true, charge: 0 } as const;
  if (SHIPPED.has(order.status) && order.paymentMethod === "online") {
    return { allowed: true, charge: Math.min(shippedCharge, order.total) } as const;
  }
  return { allowed: false, charge: 0 } as const;
}

// Why the customer is cancelling, as they pick it
export const CANCEL_REASONS = {
  "ordered-by-mistake": "I ordered it by mistake",
  "changed-mind": "I changed my mind",
  "better-price": "I found a better price",
  "too-slow": "It's taking too long to arrive",
  "wrong-details": "I chose the wrong size, colour or address",
  other: "Something else",
} as const;
export type CancelReason = keyof typeof CANCEL_REASONS;

export const isCancelReason = (value: unknown): value is CancelReason =>
  typeof value === "string" && Object.hasOwn(CANCEL_REASONS, value);

// Paying online, an order's pieces are held for it this long while the customer pays. Paid in time,
// it's placed; after that the pieces go back to the shop, and a payment that still comes is placed
// only if they're still there (otherwise it's refunded).
export const STOCK_HOLD_MINUTES = 5;

// Refunds owed on cancelled orders paid online: due until the shop marks them refunded
export const REFUND_STATUSES = ["due", "refunded"] as const;
export type RefundStatus = (typeof REFUND_STATUSES)[number];

// Order numbers look like KYM48302917: KYM and 8 random digits, so they're easy to read out on the phone
export const ORDER_NUMBER_PREFIX = "KYM";
export const ORDER_NUMBER_DIGITS = 8;
export const ORDER_NUMBER = /^KYM\d{8}$/;
// Orders placed before 21 December 2026 have numbers like KYC5TESHSX: KY and 8 letters and digits.
// Their pages still open.
const EARLIER_ORDER_NUMBER = /^KY[0-9A-HJKMNP-TV-Z]{8}$/;
export const isOrderNumber = (value: string) => ORDER_NUMBER.test(value) || EARLIER_ORDER_NUMBER.test(value);

// The key a checkout sends with its order, so pressing the button twice makes one order
export const CHECKOUT_KEY = /^[A-Za-z0-9-]{16,64}$/;

// What a customer can ask for after delivery, for one item of an order: their money back (a return),
// or a new piece, in the same size or another (a replacement)
export const REQUEST_KINDS = ["return", "replace"] as const;
export type RequestKind = (typeof REQUEST_KINDS)[number];

export const isRequestKind = (value: unknown): value is RequestKind =>
  typeof value === "string" && (REQUEST_KINDS as readonly string[]).includes(value);

export const REQUEST_KIND_NAMES: Record<RequestKind, string> = { return: "Return", replace: "Replacement" };

// What the product's return policy, copied onto the order when it was placed, lets the customer ask
// for: a returnable product can be returned or replaced, an exchange-only one only replaced, and one
// with no returns (or no policy yet) neither
export function requestKindsFor(returns: ProductReturns | null): RequestKind[] {
  if (returns?.policy === "return") return ["return", "replace"];
  if (returns?.policy === "exchange") return ["replace"];
  return [];
}

// Why it's being sent back, as the customer picks it
export const REQUEST_REASONS = {
  "doesnt-fit": "It doesn't fit",
  damaged: "It arrived damaged or defective",
  "wrong-item": "I received the wrong item",
  "not-as-pictured": "It looks different from the photos",
  quality: "The quality isn't what I expected",
  "changed-mind": "I changed my mind",
  other: "Something else",
} as const;
export type RequestReason = keyof typeof REQUEST_REASONS;

export const isRequestReason = (value: unknown): value is RequestReason =>
  typeof value === "string" && Object.hasOwn(REQUEST_REASONS, value);

// The longest the customer's own words about it can be, in characters
export const REQUEST_DETAILS_MAX = 500;

// Where a request is. The shop approves or declines it in the admin panel, then completes it once the
// piece is back (a return, with its refund) or the new piece is sent (a replacement).
export const REQUEST_STATUSES = ["requested", "approved", "declined", "completed"] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

// Requests the shop still has to act on
export const OPEN_REQUEST_STATUSES: RequestStatus[] = ["requested", "approved"];

// A request's status as a heading, like "Return approved"
export function requestTitle(kind: RequestKind, status: RequestStatus) {
  if (status === "completed") return kind === "return" ? "Returned" : "Replacement sent";
  return `${REQUEST_KIND_NAMES[kind]} ${status}`;
}

// The longest the shop's note on a request can be, in characters
export const REQUEST_NOTE_MAX = 300;

// A return or replacement asked for, as the order page shows it
export type OrderRequestView = {
  kind: RequestKind;
  quantity: number;
  reason: RequestReason;
  // The customer's own words; empty when none
  details: string;
  // For a replacement: the size wanted
  newSize: string | null;
  status: RequestStatus;
  // When it was asked for, as an ISO date
  requestedAt: string;
  // The shop's note to the customer about it; empty when none
  note: string;
  // When the shop last changed it, as an ISO date
  updatedAt: string | null;
  // For a completed return: the money sent back for it
  refund: { amount: number; status: RefundStatus; refundedAt: string | null } | null;
};

// One item of an order: a product bought in one size. Prices are in rupees, per piece.
export type OrderItemView = {
  productId: string;
  slug: string;
  name: string;
  colour: string | null;
  image: string | null;
  size: string;
  quantity: number;
  price: number;
  mrp: number;
  // The product's shipping fee when it was ordered, counted once in the order's delivery
  shippingFee: number;
  // Its return policy when it was ordered; null when it had none
  returns: ProductReturns | null;
  // The return or replacement asked for, if any. One per item.
  request: OrderRequestView | null;
  // The sizes a replacement can come in: the product's sizes now, or the size bought when the
  // product is gone
  replacementSizes: string[];
  // The last moment a return or replacement can be asked for: the policy's days from delivery. null
  // until the order is delivered, or when the product can't be sent back.
  returnUntil: string | null;
  // What can be asked for now: nothing before delivery or after the window
  requestKinds: RequestKind[];
  // For a custom print: the customer's design, whose printing is in price and mrp; null for a plain piece
  design: DesignView | null;
};

// An order as its page shows it. Prices are in rupees; items' prices are per piece.
export type OrderView = {
  number: string;
  // When it was placed, as an ISO date
  placedAt: string;
  status: PlacedStatus;
  // When each step was reached, as ISO dates; placed is placedAt
  stepDates: Partial<Record<OrderStep, string>>;
  // When the customer last changed the delivery address
  addressChangedAt: string | null;
  cancellation: { at: string; by: "customer" | "shop"; reason: string; charge: number } | null;
  // Owed back on a cancelled order paid online
  refund: { amount: number; status: RefundStatus; refundedAt: string | null } | null;
  // The courier and tracking number, once the shop gives any
  shipment: Shipment | null;
  paymentMethod: PaymentMethod;
  items: OrderItemView[];
  address: {
    fullName: string;
    phone: string;
    line1: string;
    line2: string | null;
    landmark: string | null;
    city: string;
    state: string;
    pincode: string;
  };
  count: number;
  totalMrp: number;
  discount: number;
  subtotal: number;
  // What shipping cost: each product's shipping fee, once
  delivery: number;
  // The shipping fees waived because it was the customer's first order
  shippingWaived: number;
  // The coupon used, and what it took off; null when none
  coupon: { code: string; summary: string; discount: number } | null;
  // subtotal + delivery − the coupon's discount
  total: number;
};

// "12 December 2026", in India's time zone, so the date is the same wherever the page is built
export function formatOrderDate(iso: string) {
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(
    new Date(iso),
  );
}
