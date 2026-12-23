// How coupons work, kept in one place: what a coupon can be, what it takes off a cart, and how it's
// described to customers. Shared with the browser, so it holds nothing private.

import { formatRupees, shippingFor } from "./cart-rules";

// What a coupon takes off: a percentage of the items, a fixed amount, some items free or cheaper
// when enough are bought (buy 1 get 1, buy 2 get 1 at 50% off…), or the shipping fees
export const COUPON_KINDS = ["percent", "fixed", "buy-get", "free-shipping"] as const;
export type CouponKind = (typeof COUPON_KINDS)[number];

export const isCouponKind = (value: unknown): value is CouponKind =>
  typeof value === "string" && (COUPON_KINDS as readonly string[]).includes(value);

export const COUPON_KIND_NAMES: Record<CouponKind, string> = {
  percent: "Percentage off",
  fixed: "Fixed amount off",
  "buy-get": "Buy X, get Y",
  "free-shipping": "Free shipping",
};

// Which products it's for: everything, the products in some categories (and the categories under
// them), or chosen products
export const COUPON_SCOPES = ["all", "categories", "products"] as const;
export type CouponScope = (typeof COUPON_SCOPES)[number];

export const isCouponScope = (value: unknown): value is CouponScope =>
  typeof value === "string" && (COUPON_SCOPES as readonly string[]).includes(value);

// Codes are capital letters and digits, with single hyphens between, like KRITAYUMNEW or DIWALI-25
export const COUPON_CODE = /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/;
export const CODE_LENGTH = { min: 3, max: 20 } as const;

// What a customer typed, as a code: capitals, without spaces. Codes don't depend on case.
export const normalizeCode = (value: string) => value.replace(/\s+/g, "").toUpperCase();

export const isCouponCode = (value: string) =>
  value.length >= CODE_LENGTH.min && value.length <= CODE_LENGTH.max && COUPON_CODE.test(value);

// The most each number may be
export const COUPON_LIMITS = {
  description: 120,
  rupees: 100_000,
  buyGet: 10,
  maxUses: 1_000_000,
  perCustomer: 100,
  categories: 50,
  products: 100,
} as const;

// The rules of a coupon. Amounts are whole rupees; null means not set. Only the fields of its kind
// are set: percent for "percent", amount for "fixed", buyQuantity, getQuantity and getPercent for
// "buy-get". maxDiscount caps "percent" and "buy-get".
export type CouponRules = {
  kind: CouponKind;
  percent: number | null;
  amount: number | null;
  buyQuantity: number | null;
  getQuantity: number | null;
  // How much comes off the items got: 100 makes them free
  getPercent: number | null;
  maxDiscount: number | null;
  // Spent on the items it's for, after any discount on MRP
  minSpend: number | null;
  scope: CouponScope;
  // Category paths, like /women/western-wear, for "categories"
  categories: string[];
  // Product ids, for "products"
  products: string[];
  // Leaves out items already sold below their MRP
  excludeSaleItems: boolean;
  // Only for a customer's first order
  firstOrderOnly: boolean;
  // ISO dates; null when open-ended
  startsAt: string | null;
  endsAt: string | null;
  // How many orders can use it, in all and per customer. Cancelled orders give their use back.
  maxUses: number | null;
  perCustomer: number | null;
};

// A coupon as the admin panel shows and edits it, with how it has been used. Uses count the
// orders placed with it that weren't cancelled.
export type AdminCoupon = CouponRules & {
  id: string;
  code: string;
  // Shown to customers under the code; empty when none
  description: string;
  // Shown in the cart's list of offers, for customers to pick
  listed: boolean;
  // Paused coupons can't be used
  active: boolean;
  createdAt: string;
  updatedAt: string;
  uses: number;
  discountGiven: number;
  lastUsedAt: string | null;
};

// A product a coupon can be for, as the admin form shows it
export type ProductChoice = { id: string; name: string; colour: string | null; image: string | null; price: number; visible: boolean };

// "50% off, up to ₹300", "₹200 off", "Buy 1, get 1 free", "Free shipping"
export function describeCoupon(rules: CouponRules) {
  const cap = rules.maxDiscount ? `, up to ${formatRupees(rules.maxDiscount)}` : "";
  switch (rules.kind) {
    case "percent":
      return `${rules.percent ?? 0}% off${cap}`;
    case "fixed":
      return `${formatRupees(rules.amount ?? 0)} off`;
    case "buy-get": {
      const got = rules.getPercent === 100 || rules.getPercent === null ? "free" : `at ${rules.getPercent}% off`;
      return `Buy ${rules.buyQuantity ?? 1}, get ${rules.getQuantity ?? 1} ${got}${cap}`;
    }
    case "free-shipping":
      return "Free shipping";
  }
}

// Whether it's for every item in the shop, so its messages needn't say "eligible"
const coversEverything = (rules: CouponRules) => rules.scope === "all" && !rules.excludeSaleItems;

const IST = "Asia/Kolkata";
const shortDates = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: IST });

// "31 Dec 2026", in India's time, so the server and the browser agree
export const formatCouponDate = (date: Date | string) => shortDates.format(new Date(date));

const dayParts = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: IST });

// The day in India, as YYYY-MM-DD, for a date field
export const indianDay = (date: Date | string) => dayParts.format(new Date(date));

// The first and last moment of a day (YYYY-MM-DD) in India: a coupon starts at midnight of its first
// day and lasts through its last day
export const startOfIndianDay = (day: string) => new Date(`${day}T00:00:00.000+05:30`);
export const endOfIndianDay = (day: string) => new Date(`${day}T23:59:59.999+05:30`);

// A real day written as YYYY-MM-DD, not one like 2026-02-30
export const isDay = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(startOfIndianDay(value).getTime()) && indianDay(startOfIndianDay(value)) === value;

// The conditions shown under a coupon, in the customer's words. categoryName gives a category's
// name from its path.
export function couponTerms(rules: CouponRules, categoryName: (path: string) => string | null, now = new Date()) {
  const terms: string[] = [];
  if (rules.minSpend) {
    terms.push(
      coversEverything(rules)
        ? `On orders of ${formatRupees(rules.minSpend)} or more`
        : `When you spend ${formatRupees(rules.minSpend)} or more on eligible items`,
    );
  }
  if (rules.scope === "categories" && rules.categories.length > 0) {
    const names = rules.categories.map((path) => categoryName(path)).filter((name): name is string => Boolean(name));
    terms.push(names.length > 0 ? `Only on ${names.join(", ")}` : "Only on some categories");
  }
  if (rules.scope === "products") terms.push("Only on selected products");
  if (rules.excludeSaleItems) terms.push("Not on items already on sale");
  if (rules.kind === "buy-get") terms.push("The lowest-priced items are the ones discounted");
  if (rules.firstOrderOnly) terms.push("For your first order");
  if (rules.perCustomer === 1) terms.push("Once per customer");
  else if (rules.perCustomer) terms.push(`Up to ${rules.perCustomer} times per customer`);
  if (rules.startsAt && new Date(rules.startsAt) > now) terms.push(`From ${formatCouponDate(rules.startsAt)}`);
  if (rules.endsAt) terms.push(`Valid till ${formatCouponDate(rules.endsAt)}`);
  return terms;
}

// An item of the cart as a coupon sees it. Prices are per piece, in rupees.
export type CouponLine = {
  productId: string;
  // The product's category path; null when it has none
  category: string | null;
  price: number;
  mrp: number;
  quantity: number;
  shippingFee: number;
};

const inCategory = (category: string | null, paths: string[]) =>
  category !== null && paths.some((path) => category === path || category.startsWith(`${path}/`));

// Whether the coupon is for this item
export function isEligible(rules: CouponRules, line: CouponLine) {
  if (rules.excludeSaleItems && line.mrp > line.price) return false;
  if (rules.scope === "categories") return inCategory(line.category, rules.categories);
  if (rules.scope === "products") return rules.products.includes(line.productId);
  return true;
}

const itemsWord = (count: number) => (count === 1 ? "item" : "items");

export type CouponPrice =
  // What it takes off, in rupees, and a nudge to get more out of it, like "Add 1 more item to get another one free"
  | { result: "applied"; discount: number; note: string | null }
  // The cart doesn't meet its conditions yet: why, in the customer's words
  | { result: "not-yet"; message: string };

// What the coupon takes off these items. shippingCharged is what shipping costs them now, which a
// free-shipping coupon takes off. Amounts are whole rupees, rounded down, so a coupon never takes
// off more than it says.
export function priceCoupon(rules: CouponRules, lines: CouponLine[], shippingCharged: number): CouponPrice {
  const eligible = lines.filter((line) => isEligible(rules, line));
  const broad = coversEverything(rules);
  if (eligible.length === 0) {
    return {
      result: "not-yet",
      message:
        rules.scope === "all" && rules.excludeSaleItems
          ? "This coupon isn't for items already on sale."
          : "This coupon doesn't apply to anything in your cart.",
    };
  }
  const spent = eligible.reduce((total, line) => total + line.price * line.quantity, 0);
  if (rules.minSpend && spent < rules.minSpend) {
    return {
      result: "not-yet",
      message: `Add ${formatRupees(rules.minSpend - spent)} more${broad ? "" : " of eligible items"} to use this coupon.`,
    };
  }
  const capped = (discount: number) => Math.min(rules.maxDiscount ? Math.min(discount, rules.maxDiscount) : discount, spent);

  let discount = 0;
  let note: string | null = null;
  switch (rules.kind) {
    case "percent":
      discount = capped(Math.floor((spent * (rules.percent ?? 0)) / 100));
      break;
    case "fixed":
      discount = Math.min(rules.amount ?? 0, spent);
      break;
    case "buy-get": {
      const buy = rules.buyQuantity ?? 1;
      const get = rules.getQuantity ?? 1;
      const getPercent = rules.getPercent ?? 100;
      const group = buy + get;
      // Every piece, cheapest first: in each full group of buy + get pieces, get of them are
      // discounted, and the cheapest pieces are the ones taken
      const pieces = eligible.flatMap((line) => Array.from({ length: line.quantity }, () => line.price)).sort((a, b) => a - b);
      const gotWord = getPercent === 100 ? "free" : `at ${getPercent}% off`;
      const eligibleWord = broad ? "" : " eligible";
      if (pieces.length < group) {
        const need = group - pieces.length;
        return {
          result: "not-yet",
          message: `Add ${need} more${eligibleWord} ${itemsWord(need)} to get ${get === 1 ? "one" : get} ${gotWord}.`,
        };
      }
      const discounted = Math.floor(pieces.length / group) * get;
      discount = capped(pieces.slice(0, discounted).reduce((total, price) => total + Math.floor((price * getPercent) / 100), 0));
      const left = pieces.length % group;
      if (left >= buy) {
        const need = group - left;
        note = `Add ${need} more${eligibleWord} ${itemsWord(need)} to get ${get === 1 ? "another one" : `${get} more`} ${gotWord}.`;
      }
      break;
    }
    case "free-shipping":
      discount = Math.min(shippingFor(eligible), shippingCharged);
      if (discount === 0) return { result: "not-yet", message: "Shipping is already free on this order." };
      break;
  }
  if (discount <= 0) return { result: "not-yet", message: "This coupon doesn't take anything off your cart." };
  return { result: "applied", discount, note };
}

// The coupon on a cart, as the cart and checkout show it
export type CartCoupon = {
  // null when the coupon no longer exists
  id: string | null;
  kind: CouponKind | null;
  code: string;
  // "50% off, up to ₹300"; empty when the coupon no longer exists
  summary: string;
  // Taken off the total, in rupees; 0 while it can't be used
  discount: number;
  // Why it can't be used now, in the customer's words; null when it's taken off the total
  problem: string | null;
  // A nudge to get more out of it
  note: string | null;
};

// A coupon the cart offers the customer to pick
export type CouponOffer = {
  code: string;
  summary: string;
  description: string;
  terms: string[];
  // What it would take off this cart; null when the cart doesn't meet its conditions yet
  discount: number | null;
  // Why it can't be used yet, like "Add ₹200 more to use this coupon"; null when it can
  message: string | null;
};

// Where a coupon is, for the admin panel
export const COUPON_STATUSES = ["active", "scheduled", "paused", "expired", "used-up"] as const;
export type CouponStatus = (typeof COUPON_STATUSES)[number];

export const COUPON_STATUS_NAMES: Record<CouponStatus, string> = {
  active: "Active",
  scheduled: "Scheduled",
  paused: "Paused",
  expired: "Expired",
  "used-up": "Used up",
};

export function couponStatus(coupon: Pick<AdminCoupon, "active" | "startsAt" | "endsAt" | "maxUses" | "uses">, now = new Date()): CouponStatus {
  if (!coupon.active) return "paused";
  if (coupon.endsAt && new Date(coupon.endsAt) < now) return "expired";
  if (coupon.maxUses && coupon.uses >= coupon.maxUses) return "used-up";
  if (coupon.startsAt && new Date(coupon.startsAt) > now) return "scheduled";
  return "active";
}
