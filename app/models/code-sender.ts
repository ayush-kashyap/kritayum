import "server-only";
import { deleteModel, Schema, model, models } from "mongoose";

// One record per network (an IPv4 address, or an IPv6 /64) that has asked for emailed codes: the
// limits on sending them are per network, not per email address, so nobody can stop someone else
// getting their codes by asking for codes to their address. See lib/code-guard.ts.
const codeSenderSchema = new Schema({
  // The network, as ipKey() gives it
  _id: { type: String, required: true },
  // Codes sent in the last 5 minutes
  sends: { type: [Date], default: [] },
  // Codes sent in a row: back to 0 when someone signs in with a code from here, or after a quiet day
  streak: { type: Number, default: 0 },
  lastSentAt: { type: Date },
  // Set when the network asked for one code too many: it gets no more codes until an admin lifts it
  blockedAt: { type: Date },
  blockedNote: { type: String },
  // MongoDB deletes the record a day after its last code. Removed while blocked, so a block stays.
  purgeAt: { type: Date, expires: 0 },
});

const createCodeSenderModel = () => model("CodeSender", codeSenderSchema);

// Made once. In development a hot reload runs this file again, and the model is made afresh so
// schema changes apply: an old one would silently drop fields added since the server started.
if (models.CodeSender && process.env.NODE_ENV !== "production") deleteModel("CodeSender");
export const CodeSenderModel =
  (models.CodeSender as ReturnType<typeof createCodeSenderModel> | undefined) ?? createCodeSenderModel();
