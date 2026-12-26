import "server-only";
import { deleteModel, Schema, model, models } from "mongoose";

// An email the shop sent once for a key, like "order-placed-KYM12345678" (see sendEmail in
// app/lib/mail.ts): another send with the same key is skipped, so a double click, two requests at
// once or a retry never email a customer twice
const emailSendSchema = new Schema(
  {
    _id: { type: String, required: true },
    sentAt: { type: Date, required: true },
    // MongoDB deletes the record after 30 days
    purgeAt: { type: Date, required: true, expires: 0 },
  },
  { versionKey: false },
);

const createEmailSendModel = () => model("EmailSend", emailSendSchema);

// Made once. In development a hot reload runs this file again, and the model is made afresh so
// schema changes apply: an old one would silently drop fields added since the server started.
if (models.EmailSend && process.env.NODE_ENV !== "production") deleteModel("EmailSend");
export const EmailSendModel = (models.EmailSend as ReturnType<typeof createEmailSendModel> | undefined) ?? createEmailSendModel();
