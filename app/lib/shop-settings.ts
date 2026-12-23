import "server-only";
import { cacheLife, cacheTag, revalidateTag } from "next/cache";
import { isDatabaseUnavailable, requireDatabase } from "@/app/lib/db";
import { DEFAULT_CANCELLATION_CHARGE } from "@/app/lib/order-rules";
import { onlinePaymentsEnabled } from "@/app/lib/razorpay";
import { EMPTY_STORE_DETAILS, STORE_DAY_FIELDS, STORE_TEXT_FIELDS, type StoreDetails } from "@/app/lib/store-details";
import { ShopSettingsModel } from "@/app/models/shop-settings";

// For clearing the cached copy the policy pages use, whenever a setting changes
export const SETTINGS_TAG = "shop-settings";

export type Settings = StoreDetails & { cancellationCharge: number };

const SETTINGS_FIELDS = Object.fromEntries(["cancellationCharge", ...STORE_TEXT_FIELDS, ...STORE_DAY_FIELDS].map((field) => [field, 1]));

type SettingsRow = Partial<Record<keyof Settings, string | number | null>>;

function toSettings(row: SettingsRow | null): Settings {
  const settings: Settings = { ...EMPTY_STORE_DETAILS, cancellationCharge: DEFAULT_CANCELLATION_CHARGE };
  if (!row) return settings;
  if (typeof row.cancellationCharge === "number") settings.cancellationCharge = row.cancellationCharge;
  for (const field of STORE_TEXT_FIELDS) if (typeof row[field] === "string") settings[field] = row[field];
  for (const field of STORE_DAY_FIELDS) if (typeof row[field] === "number") settings[field] = row[field];
  return settings;
}

// The shop's settings, read fresh each time, so a change in the admin panel applies at once
export async function getShopSettings(): Promise<Settings> {
  await requireDatabase();
  return toSettings(await ShopSettingsModel.findOne({ key: "shop" }, SETTINGS_FIELDS).lean<SettingsRow>());
}

// What the policy pages state: the settings, and whether customers can pay online. Kept in Next.js's
// cache, so the pages are built ahead and cost no database trip; saving a setting clears it.
export type PolicyFacts = Settings & { onlinePayments: boolean };

export async function getPolicyFacts(): Promise<PolicyFacts> {
  "use cache";
  cacheTag(SETTINGS_TAG);
  const onlinePayments = onlinePaymentsEnabled();
  try {
    const settings = await getShopSettings();
    cacheLife("days");
    return { ...settings, onlinePayments };
  } catch (error) {
    if (!isDatabaseUnavailable(error)) throw error;
    // The defaults, with nothing the shop filled in, until the database answers; asked again within minutes
    cacheLife("minutes");
    return { ...toSettings(null), onlinePayments };
  }
}

// Saves a change to the settings. Empty text and missing days are removed, not saved as blanks.
// Throws Mongoose's ValidationError for a value its rules refuse.
export async function saveShopSettings(change: Partial<Settings>): Promise<Settings> {
  await requireDatabase();
  const row = (await ShopSettingsModel.findOne({ key: "shop" })) ?? new ShopSettingsModel({ key: "shop" });
  for (const [field, value] of Object.entries(change)) {
    row.set(field, value === "" || value === null ? undefined : value);
  }
  await row.save();
  revalidateTag(SETTINGS_TAG, { expire: 0 });
  return toSettings(row.toObject() as SettingsRow);
}
