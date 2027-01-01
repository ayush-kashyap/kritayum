import "server-only";
import { requireDatabase } from "@/app/lib/db";
import { isGrantableRole, type StaffRole } from "@/app/lib/staff-roles";
import { StaffInviteModel } from "@/app/models/staff-invite";
import { StaffMemberModel } from "@/app/models/staff-member";

// Kept apart from admin.ts, which needs next/headers, so proxy.ts can use it too

// Where the admin panel lives
export const ADMIN_PATH = "/v1/admin";

// The role a super admin is viewing the panel as, to see and check what that role can do (see
// lib/admin.ts and app/api/admin/view-as). Only counts for super admins, and every role is below
// theirs, so it can only lower what they can do. Lasts 2 hours at most.
export const VIEW_AS_COOKIE = "kritayum_view_as";
export const VIEW_AS_SECONDS = 2 * 60 * 60;

// The super admins: the email addresses in ADMIN_EMAILS, separated by commas, such as
// ADMIN_EMAILS=owner@example.com in .env.local or the server's settings. Set there only, so nobody
// can remove them from the panel. They sign in like customers. With ADMIN_EMAILS unset there are no
// super admins, and only people already on the team can open the panel.
export function superAdminEmails() {
  return [
    ...new Set(
      (process.env.ADMIN_EMAILS ?? "")
        .split(",")
        .map((address) => address.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
}

export const isSuperAdminEmail = (email: string) => superAdminEmails().includes(email.trim().toLowerCase());

// The role of whoever has this email address: super admin, the role saved for them, or null when
// they aren't on the team. Read fresh each time, so a role taken away stops working at once.
export async function staffRoleFor(email: string): Promise<StaffRole | null> {
  if (isSuperAdminEmail(email)) return "super-admin";
  await requireDatabase();
  const member = await StaffMemberModel.findOne({ email: email.trim().toLowerCase() }, { role: 1 }).lean();
  return member && isGrantableRole(member.role) ? member.role : null;
}

// What someone who just signed up can do in the panel, for the owners' alert: the role they have, or
// the one a team invitation still waiting for them gives (they accept it once they have an account).
// null for a customer.
export async function panelAccessAtSignUp(email: string): Promise<{ role: StaffRole; invited: boolean } | null> {
  const role = await staffRoleFor(email);
  if (role) return { role, invited: false };
  const invite = await StaffInviteModel.findOne({ email: email.trim().toLowerCase(), tokenExpiresAt: { $gt: new Date() } }, { role: 1 }).lean();
  return invite && isGrantableRole(invite.role) ? { role: invite.role, invited: true } : null;
}

export function isAdminPath(pathname: string) {
  return pathname === ADMIN_PATH || pathname.startsWith(`${ADMIN_PATH}/`);
}
