import "server-only";
import { redirect } from "next/navigation";
import { isDatabaseUnavailable } from "@/app/lib/db";
import { loginPathFor } from "@/app/lib/return-path";
import { getCurrentUser } from "@/app/lib/session";
import { toPublicUser } from "@/app/models/user";

export type Account = ReturnType<typeof toPublicUser>;

// The signed-in customer, for an account page. Signed-out visitors go to sign-in and come back to
// path afterwards. null means the database is down, and the page should say so.
export async function loadAccount(path: string): Promise<Account | null> {
  let user: Awaited<ReturnType<typeof getCurrentUser>>;
  try {
    user = await getCurrentUser();
  } catch (error) {
    if (isDatabaseUnavailable(error)) return null;
    throw error;
  }
  if (!user) redirect(loginPathFor(path));
  // Accounts from before passwords make one first (see components/password-gate.tsx)
  if (!user.passwordSetAt) redirect("/set-password");
  return toPublicUser(user);
}
