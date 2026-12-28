import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { User } from "lucide-react";
import logo from "@/app/assets/logo.png";
import logoCream from "@/app/assets/logo_cream.png";
import AccountMenu from "@/app/components/account-menu";
import PasswordGate from "@/app/components/password-gate";
import ThemeToggle from "@/app/components/theme-toggle";
import { isDatabaseUnavailable } from "@/app/lib/db";
import { getStaffAccess, getStaffRole } from "@/app/lib/admin";
import { getCurrentUser } from "@/app/lib/session";
import { roleText, type StaffRole } from "@/app/lib/staff-roles";
import AdminNav, { AdminNavLinks } from "./admin-nav";
import RoleSwitch, { RoleChip, ViewingAsNotice } from "./role-switch";

// The admin panel, at /v1/admin. Only the team can open it: the super admins in ADMIN_EMAILS and the
// people given a role on the Team page (see lib/staff-roles.ts and lib/admin-access.ts). proxy.ts turns
// everyone else away before a page starts, and each page and API checks the role again.

export const metadata: Metadata = {
  title: { template: "%s | Kritayum admin", default: "Kritayum admin" },
  robots: { index: false, follow: false },
};

// The role in use and the role held (see lib/admin.ts); nulls while the database is down
async function readAccess(): Promise<{ role: StaffRole | null; realRole: StaffRole | null }> {
  try {
    return await getStaffAccess();
  } catch (error) {
    if (!isDatabaseUnavailable(error)) throw error;
    return { role: null, realRole: null };
  }
}

// The profile menu: who's signed in and their role, the way back to the shop, and signing out
async function AdminAccountMenu() {
  let user: Awaited<ReturnType<typeof getCurrentUser>> = null;
  try {
    user = await getCurrentUser();
  } catch (error) {
    if (!isDatabaseUnavailable(error)) throw error;
  }
  const { role, realRole } = await readAccess();
  const roleName = role && realRole ? roleText(role, realRole) : null;
  // Only the team gets this far, so the database being down still means someone is signed in
  return <AccountMenu inAdmin account={{ name: user?.name ?? null, email: user?.email ?? null, isAdmin: true, role: roleName }} />;
}

// The signed-in person's role, beside the profile menu. A super admin can view the panel as any other
// role from it.
async function AdminRole() {
  const { role, realRole } = await readAccess();
  if (!role) return null;
  return realRole === "super-admin" ? <RoleSwitch role={role} /> : <RoleChip role={role} />;
}

// Above every page while a super admin views the panel as another role
async function ViewingAs() {
  const { role, realRole } = await readAccess();
  return realRole === "super-admin" && role && role !== "super-admin" ? <ViewingAsNotice role={role} /> : null;
}

// The tabs the signed-in person's role can open
async function AdminTabs() {
  let role: Awaited<ReturnType<typeof getStaffRole>> = null;
  try {
    role = await getStaffRole();
  } catch (error) {
    if (!isDatabaseUnavailable(error)) throw error;
  }
  return <AdminNav role={role} />;
}

export default function AdminLayout({ children }: LayoutProps<"/v1/admin">) {
  return (
    <div className="flex flex-1 flex-col bg-background font-serif">
      <Suspense fallback={null}>
        <PasswordGate />
      </Suspense>
      {/* Stays at the top of the screen while the page scrolls; its height is in globals.css */}
      <header id="admin-header" className="sticky top-0 z-40 border-b bg-card print:hidden">
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center gap-3 px-4 sm:px-6 lg:h-20">
          <Link
            href="/v1/admin"
            className="flex shrink-0 items-center gap-2.5 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring lg:gap-3"
          >
            {/* The same size and nudge as the shop's logo (see site-header.tsx) */}
            <Image className="h-10 w-auto max-w-none translate-y-[5%] lg:h-15 dark:hidden" src={logo} height={60} loading="eager" alt="Kritayum" />
            <Image
              className="hidden h-10 w-auto max-w-none translate-y-[5%] lg:h-15 dark:block"
              src={logoCream}
              height={60}
              loading="eager"
              alt="Kritayum"
            />
            {/* On phones the role beside the profile menu takes its place, so the header fits */}
            <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-bold tracking-wider text-primary-foreground uppercase max-sm:hidden lg:px-2.5 lg:text-sm">
              Admin
            </span>
          </Link>
          <div className="ml-auto flex min-w-0 items-center gap-1 sm:gap-3">
            <Suspense fallback={null}>
              <AdminRole />
            </Suspense>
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
        <Suspense fallback={<AdminNavLinks pathname={null} role={null} />}>
          <AdminTabs />
        </Suspense>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pt-8 pb-16 sm:px-6 print:max-w-none print:p-0">
        <Suspense fallback={null}>
          <ViewingAs />
        </Suspense>
        {children}
      </main>
    </div>
  );
}
