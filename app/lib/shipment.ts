// How an order travels once it ships: the courier, its tracking number and a link to follow it. The
// shop fills in what it has, when it ships or later; customers see it on their order's page and in
// the emails. Nothing server-only, so the admin form checks the same rules.

export const SHIPMENT_MAX = { courier: 60, trackingNumber: 60, trackingUrl: 500 } as const;

export type Shipment = { courier: string | null; trackingNumber: string | null; trackingUrl: string | null };

export const NO_SHIPMENT: Shipment = { courier: null, trackingNumber: null, trackingUrl: null };

export const hasShipment = (shipment: Shipment | null | undefined): shipment is Shipment =>
  Boolean(shipment && (shipment.courier || shipment.trackingNumber || shipment.trackingUrl));

// The shipment saved on an order, as the pages show it
export function readShipment(saved: { courier?: string | null; trackingNumber?: string | null; trackingUrl?: string | null } | null | undefined) {
  const shipment: Shipment = {
    courier: saved?.courier || null,
    trackingNumber: saved?.trackingNumber || null,
    trackingUrl: saved?.trackingUrl || null,
  };
  return hasShipment(shipment) ? shipment : null;
}

const oneLine = (value: string) => value.replace(/\s+/g, " ").trim();

// A web address to follow the parcel: https:// is added when it's left out. undefined when it isn't one.
export function tidyTrackingUrl(value: string): string | null | undefined {
  const typed = value.trim();
  if (!typed) return null;
  const withScheme = /^[a-z][a-z\d+.-]*:/i.test(typed) ? typed : `https://${typed}`;
  try {
    const url = new URL(withScheme);
    if ((url.protocol !== "https:" && url.protocol !== "http:") || !url.hostname.includes(".")) return undefined;
    return url.href;
  } catch {
    return undefined;
  }
}

// The courier details a request sends: { courier, trackingNumber, trackingUrl }, each text or empty.
// Returns them tidied, or what's wrong with each.
export function readShipmentInput(value: unknown): { shipment: Shipment } | { fields: Partial<Record<keyof Shipment, string>> } {
  const fields: Partial<Record<keyof Shipment, string>> = {};
  if (typeof value !== "object" || value === null || Array.isArray(value)) return { fields: { courier: "Fill in the courier details again" } };
  const input = value as Record<string, unknown>;
  const text = (key: keyof Shipment) => {
    const typed = input[key];
    if (typed == null) return "";
    if (typeof typed !== "string") {
      fields[key] = "Fill this in again";
      return "";
    }
    return typed;
  };
  const courier = oneLine(text("courier"));
  const trackingNumber = oneLine(text("trackingNumber"));
  const trackingUrl = tidyTrackingUrl(text("trackingUrl"));
  if (courier.length > SHIPMENT_MAX.courier) fields.courier = `Keep the courier's name to ${SHIPMENT_MAX.courier} characters`;
  if (trackingNumber.length > SHIPMENT_MAX.trackingNumber) {
    fields.trackingNumber = `Keep the tracking number to ${SHIPMENT_MAX.trackingNumber} characters`;
  }
  if (trackingUrl === undefined) fields.trackingUrl = "Enter a web address, like https://www.delhivery.com/track/package/1234";
  else if (trackingUrl && trackingUrl.length > SHIPMENT_MAX.trackingUrl) {
    fields.trackingUrl = `Keep the link to ${SHIPMENT_MAX.trackingUrl} characters`;
  }
  if (Object.keys(fields).length > 0) return { fields };
  return { shipment: { courier: courier || null, trackingNumber: trackingNumber || null, trackingUrl: trackingUrl ?? null } };
}
