import { withAdmin } from "@/app/lib/admin";
import { readJsonBody } from "@/app/lib/http";
import { cancelInvite, newInviteCode, resendInvite } from "@/app/lib/team-invites";

// An invitation to the team, from the Team page. For people whose role includes Team.

// { action: "code" }: a new code, replacing the last, only for whoever sent the invitation.
// { action: "email" }: emails the invitation again with a new link, for anyone who can give its role.
export async function POST(request: Request, ctx: RouteContext<"/api/admin/team/invites/[id]">) {
  const { id } = await ctx.params;
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  const action = body.action;
  if (action !== "code" && action !== "email") return Response.json({ error: "Choose a new code or another email" }, { status: 400 });
  return withAdmin("team", (staff) => (action === "code" ? newInviteCode(staff, id) : resendInvite(staff, id)));
}

// Calls the invitation off
export async function DELETE(_request: Request, ctx: RouteContext<"/api/admin/team/invites/[id]">) {
  const { id } = await ctx.params;
  return withAdmin("team", (staff) => cancelInvite(staff, id));
}
