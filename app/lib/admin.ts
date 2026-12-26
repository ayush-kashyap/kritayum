import "server-only";
import { Error as MongooseError } from "mongoose";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { isDatabaseUnavailable } from "@/app/lib/db";
import { unavailableResponse } from "@/app/lib/http";
import { loginPathFor } from "@/app/lib/return-path";
import { getCurrentUser } from "@/app/lib/session";
import { AREA_LABELS, canUse, isGrantableRole, ROLES, type AdminArea, type StaffRole } from "@/app/lib/staff-roles";
import { ADMIN_PATH, staffRoleFor, VIEW_AS_COOKIE } from "./admin-access";
import { passwordRequired } from "./account-api";

export type Admin = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;
// Someone on the team, signed in, with the role they're using (see lib/staff-roles.ts) and the one
// they have: the two differ while a super admin views the panel as another role
export type Staff = Admin & { role: StaffRole; realRole: StaffRole };

// The user with their roles added. The user is a Mongoose document, whose fields a spread wouldn't copy.
const withRole = (user: Admin, role: StaffRole, realRole: StaffRole): Staff => Object.assign(user, { role, realRole });

// The role a super admin chose to view the panel as, if any
async function viewingAs() {
  const value = (await cookies()).get(VIEW_AS_COOKIE)?.value;
  return isGrantableRole(value) ? value : null;
}

// The signed-in customer, the role they have on the team (null when they aren't on it), and the role
// they're using: the one a super admin chose to view the panel as, else the same. Once per request.
const currentStaff = cache(async () => {
  const user = await getCurrentUser();
  const realRole = user ? await staffRoleFor(user.email) : null;
  const role = realRole === "super-admin" ? ((await viewingAs()) ?? realRole) : realRole;
  return { user, role, realRole };
});

// The role the signed-in person is using on the team, or null: for the panel's tabs
export async function getStaffRole(): Promise<StaffRole | null> {
  return (await currentStaff()).role;
}

// The role in use and the role held, for the role shown in the headers and the shop's Edit buttons
export async function getStaffAccess(): Promise<{ role: StaffRole | null; realRole: StaffRole | null }> {
  const { role, realRole } = await currentStaff();
  return { role, realRole };
}

// Someone on the team, for an admin page that needs area (null: any role, like the overview).
// Signed-out visitors go to sign-in and come back to path afterwards; anyone not on the team gets
// "page not found", so the panel doesn't show it exists; someone whose role doesn't include area
// goes to the overview, which says so. null means the database is down, and the page should say so.
export async function loadAdmin(area: AdminArea | null, path: string): Promise<Staff | null> {
  let found: Awaited<ReturnType<typeof currentStaff>>;
  try {
    found = await currentStaff();
  } catch (error) {
    if (isDatabaseUnavailable(error)) return null;
    throw error;
  }
  if (!found.user) redirect(loginPathFor(path));
  if (!found.role || !found.realRole) notFound();
  if (!found.user.passwordSetAt) redirect("/set-password");
  if (area && !canUse(found.role, area)) redirect(`${ADMIN_PATH}?denied=${area}`);
  return withRole(found.user, found.role, found.realRole);
}

// Whether the browser says another website's page made the request (a form or a script posting to
// the panel's APIs). Browsers set Sec-Fetch-Site themselves, and pages can't change it. Requests
// without it (older browsers, tools) still need the session cookie, which browsers don't send with
// another site's posts (SameSite=Lax).
async function fromAnotherSite() {
  const site = (await headers()).get("sec-fetch-site");
  return site !== null && site !== "same-origin" && site !== "none";
}

// Runs an admin request for someone on the team that guard lets through (it answers the refusal,
// or null), and turns failures into answers the admin pages can show: 401 when signed out, 403 for
// requests from another website, anyone not on the team or refused, 400 with a message per field,
// 503 while the database is down
async function runForStaff(guard: (staff: Staff) => Response | null, run: (staff: Staff) => Promise<Response>): Promise<Response> {
  if (await fromAnotherSite()) {
    return Response.json({ error: "This can only be done from the admin panel.", reason: "cross-site" }, { status: 403 });
  }
  try {
    const { user, role, realRole } = await currentStaff();
    if (!user) {
      return Response.json({ error: "You've been signed out. Sign in again to continue.", reason: "signed-out" }, { status: 401 });
    }
    if (!role || !realRole) return Response.json({ error: "Only the shop's team can do this.", reason: "not-admin" }, { status: 403 });
    if (!user.passwordSetAt) return passwordRequired();
    const staff = withRole(user, role, realRole);
    return guard(staff) ?? (await run(staff));
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      return unavailableResponse("We can't reach the database right now. Try again in a few minutes.");
    }
    if (error instanceof MongooseError.ValidationError) return fieldErrorsResponse(fieldErrorsFrom(error));
    console.error("Admin request failed:", error);
    return Response.json({ error: "Something went wrong. Try again in a moment." }, { status: 500 });
  }
}

// One message per field. A problem with one size comes as "sizes.2": the form only needs "sizes".
// An admin request for someone whose role in use includes one of areas
export function withAdmin(areas: AdminArea | readonly AdminArea[], run: (staff: Staff) => Promise<Response>): Promise<Response> {
  const needed = typeof areas === "string" ? [areas] : areas;
  return runForStaff(({ role, realRole }) => {
    if (needed.some((area) => canUse(role, area))) return null;
    const what = needed.map((area) => AREA_LABELS[area]).join(" or ");
    const who = role === realRole ? `Your role (${ROLES[role].label})` : `${ROLES[role].label}, the role you're viewing the panel as,`;
    return Response.json({ error: `${who} doesn't include ${what}.`, reason: "not-allowed" }, { status: 403 });
  }, run);
}

// An admin request for a super admin only, whatever role they're viewing the panel as
export function withSuperAdmin(run: (staff: Staff) => Promise<Response>): Promise<Response> {
  return runForStaff(
    ({ realRole }) =>
      realRole === "super-admin" ? null : Response.json({ error: "Only a super admin can do this.", reason: "not-allowed" }, { status: 403 }),
    run,
  );
}

export function fieldErrorsFrom(error: MongooseError.ValidationError) {
  const fields: Record<string, string> = {};
  for (const [path, fieldError] of Object.entries(error.errors)) {
    fields[path.split(".")[0]] ??= fieldError.message;
  }
  return fields;
}

export function fieldErrorsResponse(fields: Record<string, string>) {
  return Response.json({ error: "Check the highlighted details", reason: "invalid-details", fields }, { status: 400 });
}
