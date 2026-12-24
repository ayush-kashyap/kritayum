import "server-only";
import { deleteModel, Schema, model, models, type InferSchemaType } from "mongoose";

// One record per email address: its latest code, how many wrong tries it has had, and its row of
// codes for the wait between them (lib/login-code.ts). The other limits are in lib/rate-limit.ts.
const loginCodeSchema = new Schema({
  email: { type: String, required: true, unique: true },
  // A hash of the code, never the code itself; removed once the code is used
  codeHash: { type: String },
  expiresAt: { type: Date },
  wrongTries: { type: Number, default: 0 },
  // When the code was sent, so two requests at once send one email; removed once the code is used
  sentAt: { type: Date },
  // When the last code went out, and how many have in a row since a right code was entered: each
  // waits twice as long as the one before
  lastSentAt: { type: Date },
  sendStreak: { type: Number, default: 0 },
  // MongoDB deletes the record a day after the last code went out
  purgeAt: { type: Date, required: true, expires: 0 },
});

export type LoginCode = InferSchemaType<typeof loginCodeSchema>;

const createLoginCodeModel = () => model("LoginCode", loginCodeSchema);

// Made once. In development a hot reload runs this file again, and the model is made afresh so
// schema changes apply: an old one would silently drop fields added since the server started.
if (models.LoginCode && process.env.NODE_ENV !== "production") deleteModel("LoginCode");
export const LoginCodeModel =
  (models.LoginCode as ReturnType<typeof createLoginCodeModel> | undefined) ?? createLoginCodeModel();
