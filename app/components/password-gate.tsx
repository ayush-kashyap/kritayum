import { redirect } from "next/navigation";
import { isDatabaseUnavailable } from "@/app/lib/db";
import { getCurrentUser } from "@/app/lib/session";

// Sends a signed-in customer whose account has no password yet (made before passwords) to create
// one, from every shop and admin page, so nobody is left signed in with no way back in. Renders
// nothing. Sits in a Suspense boundary: the redirect then arrives as the page streams. The account
// APIs refuse such accounts too (lib/account-api.ts), so skipping the page changes nothing.
export default async function PasswordGate() {
  let user: Awaited<ReturnType<typeof getCurrentUser>>;
  try {
    user = await getCurrentUser();
  } catch (error) {
    // The page shows the database is down on its own
    if (isDatabaseUnavailable(error)) return null;
    throw error;
  }
  if (user && !user.passwordSetAt) redirect("/set-password");
  return null;
}
