import "server-only";
import { deleteModel, Schema, model, models, type InferSchemaType } from "mongoose";

const sessionSchema = new Schema(
  {
    // A hash of the token in the customer's cookie, so a leaked database can't be used to sign in
    tokenHash: { type: String, required: true, unique: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    // MongoDB deletes the session once it expires
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { timestamps: true },
);

export type Session = InferSchemaType<typeof sessionSchema>;

const createSessionModel = () => model("Session", sessionSchema);

// Made once. In development a hot reload runs this file again, and the model is made afresh so
// schema changes apply: an old one would silently drop fields added since the server started.
if (models.Session && process.env.NODE_ENV !== "production") deleteModel("Session");
export const SessionModel =
  (models.Session as ReturnType<typeof createSessionModel> | undefined) ?? createSessionModel();
