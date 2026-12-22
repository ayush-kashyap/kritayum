import { isDatabaseUnavailable } from "@/app/lib/db";
import { unavailableResponse } from "@/app/lib/http";
import { deleteSession } from "@/app/lib/session";

// Ends the session on the server and clears the cookie. The cookie is SameSite=Lax, so
// browsers don't send it with POSTs from other websites, which can't sign anyone out.
export async function POST() {
  try {
    await deleteSession();
  } catch (error) {
    // Keeps the cookie and reports the failure, so the customer tries again and the session
    // also ends on the server, where a copied cookie would otherwise still work
    if (isDatabaseUnavailable(error)) {
      return unavailableResponse("We can't sign you out right now. Try again in a few minutes.");
    }
    throw error;
  }
  return Response.json({ status: "signed-out" });
}
