import "server-only";
import { deleteModel, Schema, model, models, type InferSchemaType } from "mongoose";

// Whether an address wants the emails written in the admin panel. Every address the shop emails
// gets one, with its own secret token for its unsubscribe link, so the link needs no sign-in and
// can't be guessed for someone else's address. Sign-in codes are always sent: they're asked for.
const emailPreferenceSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, trim: true, lowercase: true },
    token: { type: String, required: true, unique: true },
    // Set while they're unsubscribed
    unsubscribedAt: { type: Date },
  },
  { timestamps: true },
);

export type EmailPreference = InferSchemaType<typeof emailPreferenceSchema>;

const createEmailPreferenceModel = () => model("EmailPreference", emailPreferenceSchema);

// Made once. In development a hot reload runs this file again, and the model is made afresh so
// schema changes apply: an old one would silently drop fields added since the server started.
if (models.EmailPreference && process.env.NODE_ENV !== "production") deleteModel("EmailPreference");
export const EmailPreferenceModel =
  (models.EmailPreference as ReturnType<typeof createEmailPreferenceModel> | undefined) ?? createEmailPreferenceModel();
