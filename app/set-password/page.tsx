import type { Metadata } from "next";
import { redirect } from "next/navigation";
import AuthShell from "@/app/components/auth-shell";
import { isDatabaseUnavailable } from "@/app/lib/db";
import { getCurrentUser } from "@/app/lib/session";
import SetPasswordForm, { SignOutInstead } from "./set-password-form";

export const metadata: Metadata = {
  title: "Create your password | Kritayum",
  robots: { index: false },
};

// The page checks the session before it renders
export const instant = false;

// Where accounts made before passwords are sent until they create one (components/password-gate.tsx).
// Signed-out visitors sign in first; accounts that have a password go on to the shop.
export default async function SetPasswordPage() {
  let user: Awaited<ReturnType<typeof getCurrentUser>>;
  try {
    user = await getCurrentUser();
  } catch (error) {
    if (!isDatabaseUnavailable(error)) throw error;
    return (
      <AuthShell back={{ href: "/", label: "Back to shop" }}>
        <p role="alert" className="text-center text-foreground/80">
          We can&apos;t reach your account right now. Try again in a few minutes.
        </p>
      </AuthShell>
    );
  }
  if (!user) redirect("/login");
  if (user.passwordSetAt) redirect("/");

  return (
    <AuthShell back={<SignOutInstead />}>
      <SetPasswordForm email={user.email} name={user.name} />
    </AuthShell>
  );
}
