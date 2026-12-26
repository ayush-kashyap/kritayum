import { withAdmin } from "@/app/lib/admin";
import { changeStaffRole, removeStaffMember } from "@/app/lib/admin-team";
import { readJsonBody } from "@/app/lib/http";

// Changes someone's role: { from, to }, from being the role the page showed. Only for people whose
// role is below the changer's, and only to roles below it. For people whose role includes Team.
export async function PATCH(request: Request, ctx: RouteContext<"/api/admin/team/[id]">) {
  const { id } = await ctx.params;
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  return withAdmin("team", (staff) => changeStaffRole(staff, id, body));
}

// Takes someone off the team: { from }, the role the page showed. Same rules as a change.
export async function DELETE(request: Request, ctx: RouteContext<"/api/admin/team/[id]">) {
  const { id } = await ctx.params;
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  return withAdmin("team", (staff) => removeStaffMember(staff, id, body));
}
