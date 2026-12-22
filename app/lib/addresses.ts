import "server-only";
import type { AccountUser } from "@/app/lib/account-api";

const ADDRESS_FIELDS = ["fullName", "phone", "line1", "line2", "landmark", "city", "state", "pincode"] as const;
const OPTIONAL_FIELDS = new Set<string>(["line2", "landmark"]);

// The address fields sent in a request. A blank optional field is removed; a blank required one
// stays blank so the "Enter the…" message shows.
export function addressInput(body: Record<string, unknown>) {
  const input: Record<string, unknown> = {};
  for (const field of ADDRESS_FIELDS) {
    if (!(field in body)) continue;
    const value = body[field];
    const isBlank = value === null || value === undefined || (typeof value === "string" && value.trim() === "");
    input[field] = isBlank ? (OPTIONAL_FIELDS.has(field) ? undefined : "") : value;
  }
  return input;
}

// A saved address as plain data, keeping its _id so it stays the same address
type PlainAddress = { _id?: unknown; isDefault?: boolean; [field: string]: unknown };

// Changes go through a copy of the whole list that replaces it in one write. Changing one address
// often touches others too (only one can be the default), and MongoDB can't mix the two in one update.
export function saveAddresses(user: AccountUser, change: (addresses: PlainAddress[]) => PlainAddress[]) {
  const next = change(user.addresses.map((address) => address.toObject() as PlainAddress));
  // With addresses saved, one of them is always the default
  if (next.length > 0 && !next.some((address) => address.isDefault)) next[0] = { ...next[0], isDefault: true };
  user.set("addresses", next);
  return user.save();
}

export function addressNotFound() {
  return Response.json(
    { error: "That address was already removed. Reload the page to see your addresses.", reason: "not-found" },
    { status: 404 },
  );
}
