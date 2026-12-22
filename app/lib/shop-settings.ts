import "server-only";
import { requireDatabase } from "@/app/lib/db";
import { DEFAULT_CANCELLATION_CHARGE } from "@/app/lib/order-rules";
import { ShopSettingsModel } from "@/app/models/shop-settings";

export type Settings = { cancellationCharge: number };

// The shop's settings, read fresh each time, so a change in the admin panel applies at once
export async function getShopSettings(): Promise<Settings> {
  await requireDatabase();
  const row = await ShopSettingsModel.findOne({ key: "shop" }, { cancellationCharge: 1 }).lean();
  return { cancellationCharge: row?.cancellationCharge ?? DEFAULT_CANCELLATION_CHARGE };
}

// Saves a change to the settings. Throws Mongoose's ValidationError for a value its rules refuse.
export async function saveShopSettings(change: Partial<Settings>): Promise<Settings> {
  await requireDatabase();
  const row = (await ShopSettingsModel.findOne({ key: "shop" })) ?? new ShopSettingsModel({ key: "shop" });
  row.set(change);
  await row.save();
  return { cancellationCharge: row.cancellationCharge ?? DEFAULT_CANCELLATION_CHARGE };
}
