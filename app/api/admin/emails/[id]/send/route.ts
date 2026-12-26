import { withAdmin } from "@/app/lib/admin";
import { sendToTheRest } from "@/app/lib/admin-emails";

export const maxDuration = 300;

// Sends an email again to the people it didn't reach. Admins only.
export async function POST(request: Request, ctx: RouteContext<"/api/admin/emails/[id]/send">) {
  const { id } = await ctx.params;
  return withAdmin("emails", () => sendToTheRest(id));
}
