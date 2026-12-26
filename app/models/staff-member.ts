import "server-only";
import { deleteModel, Schema, model, models, type InferSchemaType } from "mongoose";
import { STAFF_ROLES } from "@/app/lib/staff-roles";

// Someone on the shop's team, other than the super admins (who are set in ADMIN_EMAILS), with the role
// that says what they can do in the admin panel (see lib/staff-roles.ts). Kept by email address, so
// a role can be given before the person has an account: it applies once they sign in with that
// address, which only its owner can, as signing up confirms it with an emailed code. Changing the
// account's email address leaves the role behind.
const staffMemberSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    role: { type: String, enum: STAFF_ROLES, required: true },
    // Who gave the role, and who last changed it, by email address
    addedBy: { type: String, required: true },
    changedBy: { type: String, required: true },
  },
  { timestamps: true },
);

export type StaffMember = InferSchemaType<typeof staffMemberSchema>;

const createStaffMemberModel = () => model("StaffMember", staffMemberSchema);

// Made once. In development a hot reload runs this file again, and the model is made afresh so
// schema changes apply: an old one would silently drop fields added since the server started.
if (models.StaffMember && process.env.NODE_ENV !== "production") deleteModel("StaffMember");
export const StaffMemberModel = (models.StaffMember as ReturnType<typeof createStaffMemberModel> | undefined) ?? createStaffMemberModel();
