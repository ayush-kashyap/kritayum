import "server-only";
import { deleteModel, Schema, model, models, type InferSchemaType } from "mongoose";
import { DEFAULT_CANCELLATION_CHARGE, MAX_CANCELLATION_CHARGE } from "@/app/lib/order-rules";
import { GSTIN, isStorePhone, MAX_STORE_DAYS, STORE_EMAIL, STORE_TEXT_MAX } from "@/app/lib/store-details";

// A number of days for the policy pages: whole, 1 to MAX_STORE_DAYS. Left out when not given.
const storeDays = {
  type: Number,
  min: [1, "Enter at least 1 day"],
  max: [MAX_STORE_DAYS, `Keep it to ${MAX_STORE_DAYS} days or fewer`],
  validate: { validator: (value: number) => Number.isInteger(value), message: "Enter whole days" },
};
const storeText = (max: number) => ({ type: String, trim: true, maxlength: [max, `Keep it to ${max} characters`] as [number, string] });

// Settings the admin panel changes, kept in one document (key "shop"). Fields left out use their
// defaults, so the shop works before anything is saved.
const shopSettingsSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, default: "shop" },
    // What cancelling an order paid online costs once it has shipped, in rupees
    cancellationCharge: {
      type: Number,
      default: DEFAULT_CANCELLATION_CHARGE,
      min: [0, "The charge can't be below ₹0"],
      max: [MAX_CANCELLATION_CHARGE, `Keep the charge to ₹${MAX_CANCELLATION_CHARGE.toLocaleString("en-IN")} or less`],
      validate: { validator: (value: number) => Number.isInteger(value), message: "Enter the charge in whole rupees" },
    },
    // The shop's own details, for the policy and contact pages (see store-details.ts). All optional.
    legalName: storeText(STORE_TEXT_MAX.legalName),
    address: storeText(STORE_TEXT_MAX.address),
    gstin: { ...storeText(STORE_TEXT_MAX.gstin), match: [GSTIN, "Enter the 15-character GST number"] },
    phone: {
      ...storeText(STORE_TEXT_MAX.phone),
      validate: { validator: isStorePhone, message: "Enter a phone number with 10 to 13 digits" },
    },
    grievanceOfficer: storeText(STORE_TEXT_MAX.grievanceOfficer),
    grievanceDesignation: storeText(STORE_TEXT_MAX.grievanceDesignation),
    grievanceEmail: { ...storeText(STORE_TEXT_MAX.grievanceEmail), lowercase: true, match: [STORE_EMAIL, "Enter a full email address"] },
    // How many days an order takes to leave, to arrive after that, and for a refund to be paid
    dispatchDays: storeDays,
    deliveryDaysMin: storeDays,
    deliveryDaysMax: storeDays,
    refundDays: storeDays,
  },
  { timestamps: true },
);

export type ShopSettings = InferSchemaType<typeof shopSettingsSchema>;

const createShopSettingsModel = () => model("ShopSettings", shopSettingsSchema);

// Made once. In development a hot reload runs this file again, and the model is made afresh so
// schema changes apply: an old one would silently drop fields added since the server started.
if (models.ShopSettings && process.env.NODE_ENV !== "production") deleteModel("ShopSettings");
export const ShopSettingsModel =
  (models.ShopSettings as ReturnType<typeof createShopSettingsModel> | undefined) ?? createShopSettingsModel();
