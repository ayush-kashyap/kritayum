import { cookies } from "next/headers";
import { withSuperAdmin } from "@/app/lib/admin";
import { VIEW_AS_COOKIE, VIEW_AS_SECONDS } from "@/app/lib/admin-access";
import { readJsonBody } from "@/app/lib/http";
import { isGrantableRole } from "@/app/lib/staff-roles";

// Lets a super admin use the panel as another role for a while, to see and check what it can do:
// { role }, or { role: null } to go back. Every page and API then follows that role, until they go
// back or 2 hours pass (see VIEW_AS_COOKIE). Super admins only.
export async function POST(request: Request) {
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  const { role } = body;
  if (role !== null && !isGrantableRole(role)) {
    return Response.json({ error: "Choose one of the roles", reason: "invalid-details" }, { status: 400 });
  }

  return withSuperAdmin(async () => {
    const jar = await cookies();
    if (role === null) {
      jar.delete(VIEW_AS_COOKIE);
    } else {
      jar.set(VIEW_AS_COOKIE, role, {
        httpOnly: true,
        // HTTPS only once deployed; plain http://localhost keeps working in development
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: VIEW_AS_SECONDS,
      });
    }
    return Response.json({ role });
  });
}
