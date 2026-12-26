import "server-only";
import { deleteModel, Schema, model, models, type InferSchemaType } from "mongoose";

// A signed-in customer opening the checkout page, for the admin panel's Insights: who reached the last
// step and left. One for each customer and day in India, however often they open it that day. It notes
// when they started paying online and when they ordered. MongoDB deletes it after 180 days.
const checkoutVisitSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, required: true },
    // Like "2026-12-27", in India's time
    day: { type: String, required: true },
    startedAt: { type: Date, required: true },
    lastSeenAt: { type: Date, required: true },
    // The cart the last time they opened it: how many pieces, and its total in rupees
    pieces: { type: Number, required: true, min: 0 },
    total: { type: Number, required: true, min: 0 },
    // The order made from it. paymentStartedAt: when an online payment was started for it;
    // orderedAt: once it was placed (paid, for an online one).
    orderNumber: { type: String },
    paymentStartedAt: { type: Date },
    orderedAt: { type: Date },
    purgeAt: { type: Date, required: true, expires: 0 },
  },
  { versionKey: false },
);
checkoutVisitSchema.index({ user: 1, day: 1 }, { unique: true });
checkoutVisitSchema.index({ startedAt: -1 });
checkoutVisitSchema.index({ user: 1, lastSeenAt: -1 });

export type CheckoutVisit = InferSchemaType<typeof checkoutVisitSchema>;

const createCheckoutVisitModel = () => model("CheckoutVisit", checkoutVisitSchema);

// Made once. In development a hot reload runs this file again, and the model is made afresh so
// schema changes apply: an old one would silently drop fields added since the server started.
if (models.CheckoutVisit && process.env.NODE_ENV !== "production") deleteModel("CheckoutVisit");
export const CheckoutVisitModel = (models.CheckoutVisit as ReturnType<typeof createCheckoutVisitModel> | undefined) ?? createCheckoutVisitModel();
