import "server-only";
import { deleteModel, Schema, model, models, type InferSchemaType } from "mongoose";

export const RECIPIENT_STATUSES = ["pending", "sent", "failed", "skipped"] as const;
export const SENT_EMAIL_STATUSES = ["sending", "sent", "partial", "failed"] as const;

// One person an email went (or was meant to go) to
const recipientSchema = new Schema(
  {
    email: { type: String, required: true },
    name: { type: String },
    // Whether they have an account, for the footer
    customer: { type: Boolean, default: false },
    // pending: not sent yet; skipped: they've unsubscribed
    status: { type: String, enum: RECIPIENT_STATUSES, default: "pending" },
    // The email's Message-ID, to find it in Brevo's logs
    messageId: { type: String },
    // Resend's id, on emails sent before the switch to Brevo
    resendId: { type: String },
    error: { type: String },
  },
  { _id: false },
);

// An email written in the admin panel and sent through Brevo, with what happened for each person.
// The words are kept as written, so the email can be shown again as it was sent.
const sentEmailSchema = new Schema(
  {
    subject: { type: String, required: true },
    heading: { type: String, default: "" },
    message: { type: String, required: true },
    greeting: { type: Boolean, default: true },
    buttonLabel: { type: String, default: "" },
    buttonUrl: { type: String, default: "" },
    // Who it's sent from, as the email service gets it, like "Kritayum <hello@kritayum.in>". Emails sent before
    // the sender could be chosen have none: they went from MAIL_FROM.
    from: { type: String },
    // Typed-in addresses, or every customer
    audience: { type: String, enum: ["people", "customers"], required: true },
    sentBy: { type: String, required: true },
    // Made by the composer for each email written, so sending twice by accident sends once
    clientKey: { type: String, unique: true, sparse: true },
    status: { type: String, enum: SENT_EMAIL_STATUSES, default: "sending" },
    // How many times sending has started: the first send, then each "send to the rest"
    attempts: { type: Number, default: 0 },
    recipients: { type: [recipientSchema], default: [] },
  },
  { timestamps: true },
);

sentEmailSchema.index({ createdAt: -1 });

export type SentEmail = InferSchemaType<typeof sentEmailSchema>;

const createSentEmailModel = () => model("SentEmail", sentEmailSchema);

// Made once. In development a hot reload runs this file again, and the model is made afresh so
// schema changes apply: an old one would silently drop fields added since the server started.
if (models.SentEmail && process.env.NODE_ENV !== "production") deleteModel("SentEmail");
export const SentEmailModel =
  (models.SentEmail as ReturnType<typeof createSentEmailModel> | undefined) ?? createSentEmailModel();
