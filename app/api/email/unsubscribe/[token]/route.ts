import { setSubscribed } from "@/app/lib/admin-emails";
import { isDatabaseUnavailable } from "@/app/lib/db";
import { unavailableResponse } from "@/app/lib/http";

// Unsubscribes from the emails written in the admin panel, or subscribes again. Two callers:
// - mail apps' own Unsubscribe button, which posts "List-Unsubscribe=One-Click" as a form to the
//   address in the email's List-Unsubscribe header (RFC 8058), with no sign-in;
// - the unsubscribe page, which sends JSON: { "subscribed": false } or { "subscribed": true }.
// The token in the address is the secret: each email address has its own.
export async function POST(request: Request, ctx: RouteContext<"/api/email/unsubscribe/[token]">) {
  const { token } = await ctx.params;
  const type = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  let subscribed = false;
  if (type === "application/json") {
    const body: unknown = await request.json().catch(() => null);
    const wanted = body && typeof body === "object" ? (body as { subscribed?: unknown }).subscribed : undefined;
    if (typeof wanted !== "boolean") return Response.json({ error: "Send { \"subscribed\": true or false }" }, { status: 400 });
    subscribed = wanted;
  }
  try {
    if (!(await setSubscribed(token, subscribed))) {
      return Response.json({ error: "This unsubscribe link doesn't work.", reason: "not-found" }, { status: 404 });
    }
  } catch (error) {
    if (isDatabaseUnavailable(error)) return unavailableResponse("We can't change this right now. Please try again in a moment.");
    throw error;
  }
  return Response.json({ subscribed }, { headers: { "Cache-Control": "no-store" } });
}
