import "server-only";
import { deleteModel, Schema, model, models, type InferSchemaType } from "mongoose";
import { STAFF_ROLES } from "@/app/lib/staff-roles";

// An invitation to the team, or to a higher role on it, waiting to be accepted (see
// app/lib/team-invites.ts). Nobody gets the role until they open the emailed link, signed in with
// this address, and enter the code the person who invited them gives them. Deleted once accepted or
// called off; MongoDB deletes one nobody accepted a week after its link stopped working.
const staffInviteSchema = new Schema(
  {
    // One invitation waiting for each address
    email: { type: String, required: true, unique: true },
    role: { type: String, enum: STAFF_ROLES, required: true },
    // Their role when it was sent, for a change of role; null for someone joining the team
    from: { type: String, enum: [...STAFF_ROLES, null], default: null },
    // Who sent it: their address, their name then, and their role ("super-admin:manager" for a
    // super admin viewing the panel as Manager)
    invitedBy: { type: String, required: true },
    invitedByName: { type: String, default: null },
    invitedByRole: { type: String, required: true },
    // The emailed link's token, hashed: the link works until tokenExpiresAt
    tokenHash: { type: String, required: true, unique: true },
    tokenExpiresAt: { type: Date, required: true },
    // The code only the person who invited them sees, hashed: works once, until codeExpiresAt, and
    // stops after too many wrong tries. Left out when there's no working code.
    codeHash: { type: String, unique: true, sparse: true },
    codeExpiresAt: { type: Date },
    codeTries: { type: Number, default: 0 },
    // When the email last went out; null when it couldn't be sent
    emailedAt: { type: Date, default: null },
    purgeAt: { type: Date, required: true, expires: 0 },
  },
  { timestamps: true, versionKey: false },
);

export type StaffInvite = InferSchemaType<typeof staffInviteSchema>;

const createStaffInviteModel = () => model("StaffInvite", staffInviteSchema);

// Made once. In development a hot reload runs this file again, and the model is made afresh so
// schema changes apply: an old one would silently drop fields added since the server started.
if (models.StaffInvite && process.env.NODE_ENV !== "production") deleteModel("StaffInvite");
export const StaffInviteModel = (models.StaffInvite as ReturnType<typeof createStaffInviteModel> | undefined) ?? createStaffInviteModel();
