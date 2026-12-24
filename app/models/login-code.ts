import "server-only";
import { deleteModel, Schema, model, models, type InferSchemaType } from "mongoose";

// One record per email address: its latest code, and how many wrong tries it has had. The limits on
// sending codes are per network (models/code-sender.ts).
const loginCodeSchema = new Schema({
  email: { type: String, required: true, unique: true },
  // A hash of the code, never the code itself; removed once the code is used
  codeHash: { type: String },
  expiresAt: { type: Date },
  wrongTries: { type: Number, default: 0 },
  // When the code was sent, so two requests at once send one email
  sentAt: { type: Date },
  // MongoDB deletes the record when its code runs out
  purgeAt: { type: Date, required: true, expires: 0 },
});

export type LoginCode = InferSchemaType<typeof loginCodeSchema>;

const createLoginCodeModel = () => model("LoginCode", loginCodeSchema);

// Made once. In development a hot reload runs this file again, and the model is made afresh so
// schema changes apply: an old one would silently drop fields added since the server started.
if (models.LoginCode && process.env.NODE_ENV !== "production") deleteModel("LoginCode");
export const LoginCodeModel =
  (models.LoginCode as ReturnType<typeof createLoginCodeModel> | undefined) ?? createLoginCodeModel();
