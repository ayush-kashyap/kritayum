import { withAdmin } from "@/app/lib/admin";
import { sendTestEmail } from "@/app/lib/admin-emails";
import { readJsonBody } from "@/app/lib/http";
import { getCurrentUser } from "@/app/lib/session";

// Sends the email being written to the signed-in admin, to check it. Admins only.
export async function POST(request: Request) {
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;

  return withAdmin("emails", async () => {
    const admin = (await getCurrentUser())!;
    return sendTestEmail(body, { email: admin.email, name: admin.name });
  });
}
