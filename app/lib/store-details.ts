// The shop's own details: who runs it, where, and how fast orders ship and refunds are paid. Set in
// the admin panel's Settings and shown on the policy pages and the contact page. Every one is
// optional: the pages leave out what isn't filled in, so they never state something made up.
// Shared by the admin form and the server, so both check them the same way.

export const STORE_TEXT_FIELDS = ["legalName", "address", "gstin", "phone", "grievanceOfficer", "grievanceDesignation", "grievanceEmail"] as const;
export const STORE_DAY_FIELDS = ["dispatchDays", "deliveryDaysMin", "deliveryDaysMax", "refundDays"] as const;
export type StoreTextField = (typeof STORE_TEXT_FIELDS)[number];
export type StoreDayField = (typeof STORE_DAY_FIELDS)[number];

export type StoreDetails = Record<StoreTextField, string> & Record<StoreDayField, number | null>;

export const EMPTY_STORE_DETAILS: StoreDetails = {
  legalName: "",
  address: "",
  gstin: "",
  phone: "",
  grievanceOfficer: "",
  grievanceDesignation: "",
  grievanceEmail: "",
  dispatchDays: null,
  deliveryDaysMin: null,
  deliveryDaysMax: null,
  refundDays: null,
};

export const STORE_TEXT_MAX: Record<StoreTextField, number> = {
  legalName: 120,
  address: 300,
  gstin: 15,
  phone: 20,
  grievanceOfficer: 80,
  grievanceDesignation: 80,
  grievanceEmail: 120,
};

// The details to fill in before the shop opens: who runs it, where, how to call, and who handles
// complaints. The admin panel warns while any is empty.
export const LAUNCH_FIELDS = ["legalName", "address", "phone", "grievanceOfficer", "grievanceEmail"] as const satisfies readonly StoreTextField[];
const LAUNCH_LABELS: Record<(typeof LAUNCH_FIELDS)[number], string> = {
  legalName: "business name",
  address: "address",
  phone: "phone",
  grievanceOfficer: "grievance officer",
  grievanceEmail: "grievance email",
};

// The launch details still empty, as words for the admin panel, like ["address", "phone"]
export const missingLaunchDetails = (details: StoreDetails) =>
  LAUNCH_FIELDS.filter((field) => !details[field].trim()).map((field) => LAUNCH_LABELS[field]);

// Shipping, delivery and refunds are counted in whole days, up to this many
export const MAX_STORE_DAYS = 30;

// A GST number: state code, PAN, entity number, Z, check character (like 27AAPFU0939F1ZV)
export const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

// An email address: something@domain.tld, no spaces
export const STORE_EMAIL = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;

// A phone number as people write it: digits, spaces and hyphens, maybe a + first; 10 to 13 digits
const PHONE_CHARACTERS = /^\+?[\d][\d -]*\d$/;
export function isStorePhone(value: string) {
  const digits = value.replace(/\D/g, "").length;
  return PHONE_CHARACTERS.test(value) && digits >= 10 && digits <= 13;
}

// For a tel: link
export const phoneHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;

// Tidies what was typed: trimmed, the GST number in capitals, the email in small letters, the address's
// lines trimmed with blank ones dropped
export function tidyStoreText(field: StoreTextField, value: string) {
  if (field === "gstin") return value.replace(/\s/g, "").toUpperCase();
  if (field === "grievanceEmail") return value.trim().toLowerCase();
  if (field === "address") {
    return value
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .join("\n");
  }
  return value.trim().replace(/\s+/g, " ");
}

// What's wrong with the details, one message per field; empty when they can be saved
export function storeDetailsProblems(details: StoreDetails): Partial<Record<keyof StoreDetails, string>> {
  const problems: Partial<Record<keyof StoreDetails, string>> = {};
  for (const field of STORE_TEXT_FIELDS) {
    if (details[field].length > STORE_TEXT_MAX[field]) problems[field] = `Keep it to ${STORE_TEXT_MAX[field]} characters`;
  }
  if (!problems.gstin && details.gstin && !GSTIN.test(details.gstin)) problems.gstin = "Enter the 15-character GST number, like 27AAPFU0939F1ZV";
  if (!problems.phone && details.phone && !isStorePhone(details.phone)) problems.phone = "Enter a phone number with 10 to 13 digits";
  if (!problems.grievanceEmail && details.grievanceEmail && !STORE_EMAIL.test(details.grievanceEmail))
    problems.grievanceEmail = "Enter a full email address";
  for (const field of STORE_DAY_FIELDS) {
    const days = details[field];
    if (days !== null && (!Number.isInteger(days) || days < 1 || days > MAX_STORE_DAYS)) {
      problems[field] = `Enter whole days, from 1 to ${MAX_STORE_DAYS}`;
    }
  }
  const { deliveryDaysMin: min, deliveryDaysMax: max } = details;
  if (!problems.deliveryDaysMin && !problems.deliveryDaysMax) {
    if ((min === null) !== (max === null)) problems[min === null ? "deliveryDaysMin" : "deliveryDaysMax"] = "Fill in both, or neither";
    else if (min !== null && max !== null && min > max) problems.deliveryDaysMax = "Can't be fewer than the first number";
  }
  return problems;
}

// "1 day", "3 days"
export const dayCount = (days: number) => `${days} ${days === 1 ? "day" : "days"}`;

// "3–7 days", or "5 days" when both ends are the same
export function dayRange(min: number, max: number) {
  return min === max ? dayCount(min) : `${min}–${max} days`;
}
