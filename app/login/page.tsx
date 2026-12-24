import type { Metadata } from "next";
import { redirect } from "next/navigation";
import AuthShell from "@/app/components/auth-shell";
import { safeReturnPath } from "@/app/lib/return-path";
import { isSignedIn } from "@/app/lib/session";
import LoginForm from "./login-form";

export const metadata: Metadata = {
  title: "Sign in | Kritayum",
  description: "Sign in to Kritayum with your email and password, or create an account.",
  // Sign-in pages shouldn't show up in search results
  robots: { index: false },
};

// The page checks the session before it renders, so a signed-in customer is redirected
// straight away instead of seeing the form first
export const instant = false;

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const returnPath = safeReturnPath((await searchParams).next);
  if (await isSignedIn()) redirect(returnPath);

  return (
    <AuthShell back={{ href: returnPath, label: "Back to shop" }}>
      <LoginForm returnPath={returnPath} />
    </AuthShell>
  );
}
