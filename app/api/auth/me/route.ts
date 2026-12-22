import { isDatabaseUnavailable } from "@/app/lib/db";
import { unavailableResponse } from "@/app/lib/http";
import { getCurrentUser } from "@/app/lib/session";
import { toPublicUser } from "@/app/models/user";

// The signed-in customer's account, or 401 when nobody is signed in
export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) return Response.json({ error: "Not signed in" }, { status: 401 });
    return Response.json({ user: toPublicUser(user) });
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      return unavailableResponse("We can't load your account right now. Try again in a few minutes.");
    }
    throw error;
  }
}
