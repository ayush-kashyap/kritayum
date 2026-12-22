import "server-only";
import { deleteModel, Schema, model, models } from "mongoose";

// One record per limited action and IP address: when its recent requests came in
const rateLimitSchema = new Schema({
  // "<action>:<IP address>"
  _id: { type: String, required: true },
  hits: { type: [Date], default: [] },
  // MongoDB deletes the record once its newest request has left the limit's time window
  purgeAt: { type: Date, required: true, expires: 0 },
});

const createRateLimitModel = () => model("RateLimit", rateLimitSchema);

// Made once. In development a hot reload runs this file again, and the model is made afresh so
// schema changes apply: an old one would silently drop fields added since the server started.
if (models.RateLimit && process.env.NODE_ENV !== "production") deleteModel("RateLimit");
export const RateLimitModel =
  (models.RateLimit as ReturnType<typeof createRateLimitModel> | undefined) ?? createRateLimitModel();
