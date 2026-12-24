import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { User } from "lucide-react";
import logo from "@/app/assets/logo.svg";
import logoCream from "@/app/assets/logo_cream.svg";
import AccountMenu from "@/app/components/account-menu";
import PasswordGate from "@/app/components/password-gate";
import ThemeToggle from "@/app/components/theme-toggle";
import { isDatabaseUnavailable } from "@/app/lib/db";
import { getCurrentUser } from "@/app/lib/session";
import AdminNav, { AdminNavLinks } from "./admin-nav";

// The admin panel, at /v1/admin. Only the people in ADMIN_EMAILS can open it (see lib/admin-access.ts):
// proxy.ts turns everyone else away before a page starts, and each page and API checks again.

export const metadata: Metadata = {
  title: { template: "%s | Kritayum admin", default: "Kritayum admin" },
  robots: { index: false, follow: false },
};

// The profile menu: who's signed in, the way back to the shop, and signing out
async function AdminAccountMenu() {
  let user: Awaited<ReturnType<typeof getCurrentUser>> = null;
  try {
    user = await getCurrentUser();
  } catch (error) {
    if (!isDatabaseUnavailable(error)) throw error;
  }
  // Only admins get this far, so the database being down still means someone is signed in
  return <AccountMenu inAdmin account={{ name: user?.name ?? null, email: user?.email ?? null, isAdmin: true }} />;
}

export default function AdminLayout({ children }: LayoutProps<"/v1/admin">) {
  return (
    <div className="flex flex-1 flex-col bg-background font-serif">
      <Suspense fallback={null}>
        <PasswordGate />
      </Suspense>
      {/* Stays at the top of the screen while the page scrolls; its height is in globals.css */}
      <header id="admin-header" className="sticky top-0 z-40 border-b bg-card">
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center gap-3 px-4 sm:px-6 lg:h-20">
          <Link
            href="/v1/admin"
            className="flex shrink-0 items-center gap-2.5 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring lg:gap-3"
          >
            {/* The same size and nudge as the shop's logo (see site-header.tsx) */}
            <Image className="h-10 w-auto max-w-none translate-y-[5%] lg:h-15 dark:hidden" src={logo} alt="Kritayum" />
            <Image className="hidden h-10 w-auto max-w-none translate-y-[5%] lg:h-15 dark:block" src={logoCream} alt="Kritayum" />
            <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-bold tracking-wider text-primary-foreground uppercase lg:px-2.5 lg:text-sm">
              Admin
            </span>
          </Link>
          <div className="ml-auto flex min-w-0 items-center gap-1 sm:gap-3">
            <span className="flex p-2">
              <ThemeToggle />
            </span>
            {/* The plain icon shows for the moment before the menu arrives */}
            <Suspense fallback={<User className="box-content p-2" aria-hidden="true" />}>
              <AdminAccountMenu />
            </Suspense>
          </div>
        </div>
        {/* The tabs follow the address, which pages like /v1/admin/products/[id] only know when visited */}
        <Suspense fallback={<AdminNavLinks pathname={null} />}>
          <AdminNav />
        </Suspense>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pt-8 pb-16 sm:px-6">{children}</main>
    </div>
  );
}
