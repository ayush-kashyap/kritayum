import { fieldErrorsResponse, withAdmin } from "@/app/lib/admin";
import { readJsonBody } from "@/app/lib/http";
import { saveShopSettings, type Settings } from "@/app/lib/shop-settings";
import {
  STORE_DAY_FIELDS,
  STORE_TEXT_FIELDS,
  storeDetailsProblems,
  tidyStoreText,
  type StoreDetails,
} from "@/app/lib/store-details";

// Changes the shop's settings. The body has either or both of:
// - cancellationCharge: whole rupees
// - the store details, all together (see store-details.ts): text fields as strings ("" for none),
//   day fields as whole numbers or null
// Answers 200 { settings }, or 400 with a message per field.
export async function PATCH(request: Request) {
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  // Signed-in admins only, before anything else is said about the request
  return withAdmin("settings", async () => saveSettings(body));
}

async function saveSettings(body: Record<string, unknown>) {
  const change: Partial<Settings> = {};
  const fields: Record<string, string> = {};

  if ("cancellationCharge" in body) {
    const { cancellationCharge } = body;
    if (typeof cancellationCharge !== "number" || !Number.isFinite(cancellationCharge)) {
      fields.cancellationCharge = "Enter the charge in whole rupees";
    } else {
      change.cancellationCharge = cancellationCharge;
    }
  }

  const sendsStore = [...STORE_TEXT_FIELDS, ...STORE_DAY_FIELDS].some((field) => field in body);
  if (sendsStore) {
    const details = {} as StoreDetails;
    for (const field of STORE_TEXT_FIELDS) {
      const value = body[field];
      if (typeof value === "string") details[field] = tidyStoreText(field, value);
      else fields[field] = "Fill this in, or leave it empty";
    }
    for (const field of STORE_DAY_FIELDS) {
      const value = body[field];
      if (value === null || (typeof value === "number" && Number.isFinite(value))) details[field] = value;
      else fields[field] = "Enter whole days, or leave it empty";
    }
    if (Object.keys(fields).length === 0) Object.assign(fields, storeDetailsProblems(details));
    Object.assign(change, details);
  }

  if (Object.keys(fields).length > 0) return fieldErrorsResponse(fields);
  if (Object.keys(change).length === 0) {
    return Response.json({ error: "There's nothing to change.", reason: "invalid-details" }, { status: 400 });
  }
  return Response.json({ settings: await saveShopSettings(change) });
}
