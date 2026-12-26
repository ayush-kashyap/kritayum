import { withAdmin } from "@/app/lib/admin";
import { createAndSend } from "@/app/lib/admin-emails";
import { readJsonBody } from "@/app/lib/http";
import { getCurrentUser } from "@/app/lib/session";

// Sending to every customer can take a while: Brevo takes the emails ten at a time
export const maxDuration = 300;

// Sends a new email, answering once it's sent with what happened for each person. Admins only.
export async function POST(request: Request) {
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;

  return withAdmin("emails", async () => {
    const admin = (await getCurrentUser())!;
    return createAndSend(body, admin.email);
  });
}
