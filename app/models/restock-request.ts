import "server-only";
import { deleteModel, Schema, model, models, type InferSchemaType } from "mongoose";

// A signed-in customer asking to be emailed when a sold-out size of a product is back (see
// app/lib/restock.ts). Emailed once: then notifiedAt is set, and MongoDB deletes it 30 days later.
// Asking again for the same size starts it afresh.
const restockRequestSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, required: true },
    product: { type: Schema.Types.ObjectId, required: true },
    size: { type: String, required: true, trim: true, maxlength: 30 },
    requestedAt: { type: Date, required: true },
    notifiedAt: { type: Date },
    purgeAt: { type: Date, expires: 0 },
  },
  { versionKey: false },
);
restockRequestSchema.index({ user: 1, product: 1, size: 1 }, { unique: true });
restockRequestSchema.index({ product: 1, notifiedAt: 1 });

export type RestockRequest = InferSchemaType<typeof restockRequestSchema>;

const createRestockRequestModel = () => model("RestockRequest", restockRequestSchema);

// Made once. In development a hot reload runs this file again, and the model is made afresh so
// schema changes apply: an old one would silently drop fields added since the server started.
if (models.RestockRequest && process.env.NODE_ENV !== "production") deleteModel("RestockRequest");
export const RestockRequestModel = (models.RestockRequest as ReturnType<typeof createRestockRequestModel> | undefined) ?? createRestockRequestModel();
