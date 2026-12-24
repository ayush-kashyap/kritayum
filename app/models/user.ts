import "server-only";
import {
  deleteModel,
  Schema,
  model,
  models,
  type HydratedDocument,
  type InferSchemaType,
} from "mongoose";
import { INDIAN_STATES, MAX_ADDRESSES, PIN_CODE } from "@/app/lib/indian-states";

export const GENDERS = ["male", "female", "other"] as const;

const INDIAN_MOBILE = /^\+91[6-9]\d{9}$/;

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Stores every Indian mobile number as +91XXXXXXXXXX, however it was typed
// ("98765 43210", "+91-98765-43210", "098765 43210" all become "+919876543210")
function normalizeIndianMobile(value: unknown) {
  if (typeof value !== "string") return value;
  const match = value.replace(/[\s()-]/g, "").match(/^(?:\+?91|0)?([6-9]\d{9})$/);
  // Anything that isn't a mobile number is kept as typed so validation can reject it
  return match ? `+91${match[1]}` : value.trim();
}

const indianMobile = {
  validator: (value: string) => INDIAN_MOBILE.test(value),
  message: "Enter a 10-digit Indian mobile number",
};

const addressSchema = new Schema({
  fullName: { type: String, required: [true, "Enter the full name"], trim: true, maxlength: 100 },
  phone: {
    type: String,
    required: [true, "Enter a mobile number"],
    set: normalizeIndianMobile,
    validate: indianMobile,
  },
  line1: {
    type: String,
    required: [true, "Enter the flat or house number and street"],
    trim: true,
    maxlength: 200,
  },
  line2: { type: String, trim: true, maxlength: 200 },
  landmark: { type: String, trim: true, maxlength: 100 },
  city: { type: String, required: [true, "Enter the city or town"], trim: true, maxlength: 100 },
  state: {
    type: String,
    required: [true, "Choose a state"],
    enum: { values: INDIAN_STATES, message: "Choose a state from the list" },
  },
  pincode: {
    type: String,
    required: [true, "Enter the PIN code"],
    trim: true,
    match: [PIN_CODE, "Enter a 6-digit PIN code"],
  },
  isDefault: { type: Boolean, default: false },
});

const userSchema = new Schema(
  {
    // Optional contact number: delivery numbers are kept on each address
    phone: { type: String, set: normalizeIndianMobile, validate: indianMobile },
    name: { type: String, required: [true, "Enter your name"], trim: true, maxlength: 100 },
    gender: {
      type: String,
      required: [true, "Choose your gender"],
      enum: { values: GENDERS, message: "Choose male, female or other" },
    },
    dob: {
      type: Date,
      required: [true, "Enter your date of birth"],
      min: [new Date("1900-01-01"), "Enter a real date of birth"],
      validate: {
        validator: (value: Date) => value <= new Date(),
        message: "Date of birth can't be in the future",
      },
    },
    // Identifies the account: customers sign in with this address and their password
    email: {
      type: String,
      required: [true, "Enter your email address"],
      unique: true,
      trim: true,
      lowercase: true,
      match: [EMAIL_PATTERN, "Enter a valid email address"],
    },
    // An scrypt hash of the password (see lib/password.ts), never the password. Left out of reads
    // unless asked for with select("+passwordHash"), so it can't reach a page by accident.
    passwordHash: { type: String, select: false },
    // When the password was set. Accounts made before passwords have none, and must set one
    // before they can use the site (see lib/password-gate.tsx).
    passwordSetAt: { type: Date },
    addresses: {
      type: [addressSchema],
      default: [],
      validate: {
        validator: (addresses: unknown[]) => addresses.length <= MAX_ADDRESSES,
        message: `You can save up to ${MAX_ADDRESSES} addresses. Remove one to add another.`,
      },
    },
  },
  { timestamps: true },
);

export type User = InferSchemaType<typeof userSchema>;

const createUserModel = () => model("User", userSchema);

// Made once. In development a hot reload runs this file again, and the model is made afresh so
// schema changes apply: an old one would silently drop fields added since the server started.
if (models.User && process.env.NODE_ENV !== "production") deleteModel("User");
export const UserModel =
  (models.User as ReturnType<typeof createUserModel> | undefined) ?? createUserModel();

// The account details that are safe to send back to the customer's browser
export function toPublicUser(user: HydratedDocument<User>) {
  return {
    id: user.id as string,
    email: user.email,
    name: user.name,
    phone: user.phone ?? null,
    gender: user.gender,
    // Date of birth as YYYY-MM-DD, without a time of day
    dob: user.dob.toISOString().slice(0, 10),
    hasPassword: Boolean(user.passwordSetAt),
    passwordSetAt: user.passwordSetAt?.toISOString() ?? null,
    addresses: user.addresses.map((address) => ({
      id: String(address._id),
      fullName: address.fullName,
      phone: address.phone,
      line1: address.line1,
      line2: address.line2 ?? null,
      landmark: address.landmark ?? null,
      city: address.city,
      state: address.state,
      pincode: address.pincode,
      isDefault: address.isDefault,
    })),
  };
}
