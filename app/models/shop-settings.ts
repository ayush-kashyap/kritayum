import "server-only";
import { deleteModel, Schema, model, models, type InferSchemaType } from "mongoose";
import { DEFAULT_CANCELLATION_CHARGE, MAX_CANCELLATION_CHARGE } from "@/app/lib/order-rules";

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
