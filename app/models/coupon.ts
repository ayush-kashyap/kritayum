import "server-only";
import { deleteModel, Schema, model, models, type InferSchemaType } from "mongoose";
import { CODE_LENGTH, COUPON_CODE, COUPON_KINDS, COUPON_LIMITS, COUPON_SCOPES } from "@/app/lib/coupon-rules";

// A whole number from min to max, with a message for anything else
const whole = (min: number, max: number, what: string) => ({
  type: Number,
  min: [min, `Enter ${what} of at least ${min.toLocaleString("en-IN")}`],
  max: [max, `Enter ${what} of ${max.toLocaleString("en-IN")} or less`],
  validate: { validator: (value: number) => Number.isInteger(value), message: `Enter ${what} as a whole number` },
});

// Required when the coupon is of this kind
const forKind = (kind: string, message: string) => [
  function (this: { kind?: string }) {
    return this.kind === kind;
  },
  message,
] as [() => boolean, string];

// A code customers enter at the cart for money off. Its rules are described in coupon-rules.ts.
// Orders keep a copy of the coupon they used (see order.ts), so changing or deleting a coupon
// never changes an order already placed.
const couponSchema = new Schema(
  {
    code: {
      type: String,
      required: [true, "Enter a code"],
      unique: true,
      trim: true,
      uppercase: true,
      minlength: [CODE_LENGTH.min, `Use at least ${CODE_LENGTH.min} letters or digits`],
      maxlength: [CODE_LENGTH.max, `Keep the code to ${CODE_LENGTH.max} characters or fewer`],
      match: [COUPON_CODE, "Use only letters and digits, with single hyphens between"],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [COUPON_LIMITS.description, `Keep it to ${COUPON_LIMITS.description} characters or fewer`],
    },
    kind: { type: String, enum: COUPON_KINDS, required: [true, "Choose what the coupon takes off"] },
    percent: { ...whole(1, 100, "a percentage"), required: forKind("percent", "Enter the percentage off") },
    amount: { ...whole(1, COUPON_LIMITS.rupees, "an amount"), required: forKind("fixed", "Enter the amount off") },
    buyQuantity: { ...whole(1, COUPON_LIMITS.buyGet, "a number"), required: forKind("buy-get", "Enter how many to buy") },
    getQuantity: { ...whole(1, COUPON_LIMITS.buyGet, "a number"), required: forKind("buy-get", "Enter how many they get") },
    getPercent: { ...whole(1, 100, "a percentage"), required: forKind("buy-get", "Enter how much comes off them") },
    maxDiscount: whole(1, COUPON_LIMITS.rupees, "an amount"),
    minSpend: whole(1, COUPON_LIMITS.rupees, "an amount"),
    scope: { type: String, enum: COUPON_SCOPES, required: true, default: "all" },
    categories: {
      type: [{ type: String, trim: true, maxlength: 200 }],
      default: [],
      validate: {
        validator: (paths: string[]) => paths.length <= COUPON_LIMITS.categories,
        message: `Choose up to ${COUPON_LIMITS.categories} categories`,
      },
    },
    products: {
      type: [Schema.Types.ObjectId],
      default: [],
      validate: {
        validator: (ids: unknown[]) => ids.length <= COUPON_LIMITS.products,
        message: `Choose up to ${COUPON_LIMITS.products} products`,
      },
    },
    excludeSaleItems: { type: Boolean, default: false },
    firstOrderOnly: { type: Boolean, default: false },
    startsAt: Date,
    endsAt: {
      type: Date,
      validate: {
        validator(this: { startsAt?: Date | null }, value: Date | null) {
          return !value || !this.startsAt || value >= this.startsAt;
        },
        message: "The last day can't be before the first",
      },
    },
    maxUses: whole(1, COUPON_LIMITS.maxUses, "a number"),
    perCustomer: whole(1, COUPON_LIMITS.perCustomer, "a number"),
    listed: { type: Boolean, default: false },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);

// The cart's list of offers
couponSchema.index({ listed: 1, active: 1, createdAt: -1 });

export type Coupon = InferSchemaType<typeof couponSchema>;

const createCouponModel = () => model("Coupon", couponSchema);

// Made once. In development a hot reload runs this file again, and the model is made afresh so
// schema changes apply: an old one would silently drop fields added since the server started.
if (models.Coupon && process.env.NODE_ENV !== "production") deleteModel("Coupon");
export const CouponModel = (models.Coupon as ReturnType<typeof createCouponModel> | undefined) ?? createCouponModel();
