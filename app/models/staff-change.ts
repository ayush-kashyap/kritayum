import "server-only";
import { deleteModel, Schema, model, models, type InferSchemaType } from "mongoose";
import { STAFF_ROLES } from "@/app/lib/staff-roles";

// A record of every change to the team: who gave, changed or took away whose role, and when. Never
// edited or deleted by the panel, so it stays a true history.
const staffChangeSchema = new Schema(
  {
    at: { type: Date, required: true, index: -1 },
    // Who made the change, and their role at the time ("super-admin:manager" for a super admin
    // viewing the panel as Manager)
    by: { type: String, required: true },
    byRole: { type: String, required: true },
    // Whose role changed: from is null when it was given, to is null when it was taken away
    email: { type: String, required: true, index: true },
    from: { type: String, enum: [...STAFF_ROLES, null], default: null },
    to: { type: String, enum: [...STAFF_ROLES, null], default: null },
  },
  { versionKey: false },
);

export type StaffChange = InferSchemaType<typeof staffChangeSchema>;

const createStaffChangeModel = () => model("StaffChange", staffChangeSchema);

// Made once. In development a hot reload runs this file again, and the model is made afresh so
// schema changes apply: an old one would silently drop fields added since the server started.
if (models.StaffChange && process.env.NODE_ENV !== "production") deleteModel("StaffChange");
export const StaffChangeModel = (models.StaffChange as ReturnType<typeof createStaffChangeModel> | undefined) ?? createStaffChangeModel();
