import { withAdmin } from "@/app/lib/admin";
import { addStaffMember } from "@/app/lib/admin-team";
import { readJsonBody } from "@/app/lib/http";

// Gives someone a role on the team: { email, role }. Only roles ranked below the giver's own; see
// lib/staff-roles.ts. For people whose role includes Team.
export async function POST(request: Request) {
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  return withAdmin("team", (staff) => addStaffMember(staff, body));
}
