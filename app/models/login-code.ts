import "server-only";
import { deleteModel, Schema, model, models, type InferSchemaType } from "mongoose";

// One record per email address: its latest sign-in code, plus the counts that limit sending and guessing
const loginCodeSchema = new Schema({
  email: { type: String, required: true, unique: true },
  // A hash of the code, never the code itself; removed once the code is used
  codeHash: { type: String },
  expiresAt: { type: Date },
  wrongTries: { type: Number, default: 0 },
  sentAt: { type: Date },
  // Start of the current one-hour sending window, and how many codes went out in it
  windowStart: { type: Date },
  sendCount: { type: Number, default: 0 },
  // MongoDB deletes the record at this time, when neither the code nor the hourly limit needs it any more
  purgeAt: { type: Date, required: true, expires: 0 },
});

export type LoginCode = InferSchemaType<typeof loginCodeSchema>;

const createLoginCodeModel = () => model("LoginCode", loginCodeSchema);

// Made once. In development a hot reload runs this file again, and the model is made afresh so
// schema changes apply: an old one would silently drop fields added since the server started.
if (models.LoginCode && process.env.NODE_ENV !== "production") deleteModel("LoginCode");
export const LoginCodeModel =
  (models.LoginCode as ReturnType<typeof createLoginCodeModel> | undefined) ?? createLoginCodeModel();
