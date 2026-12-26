"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Lightbulb, ListTree, Mail, Package, Settings, ShoppingBag, TicketPercent, Users } from "lucide-react";
import { canUse, type AdminArea, type StaffRole } from "@/app/lib/staff-roles";

// area: the permission the tab needs; null for the overview, which every role has
const LINKS: { href: string; title: string; icon: typeof LayoutDashboard; area: AdminArea | null }[] = [
  { href: "/v1/admin", title: "Overview", icon: LayoutDashboard, area: null },
  { href: "/v1/admin/orders", title: "Orders", icon: ShoppingBag, area: "orders" },
  { href: "/v1/admin/products", title: "Products", icon: Package, area: "products" },
  { href: "/v1/admin/coupons", title: "Coupons", icon: TicketPercent, area: "coupons" },
  { href: "/v1/admin/menu", title: "Menu", icon: ListTree, area: "menu" },
  { href: "/v1/admin/emails", title: "Emails", icon: Mail, area: "emails" },
  { href: "/v1/admin/insights", title: "Insights", icon: Lightbulb, area: "insights" },
  { href: "/v1/admin/team", title: "Team", icon: Users, area: "team" },
  { href: "/v1/admin/settings", title: "Settings", icon: Settings, area: "settings" },
];

const isCurrent = (href: string, pathname: string) =>
  href === "/v1/admin" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

// The panel's tabs that the role can open (the overview alone while it isn't known yet). pathname is
// null while the page's address isn't known yet, which shows no tab as current.
export function AdminNavLinks({ pathname, role }: { pathname: string | null; role: StaffRole | null }) {
  return (
    <nav aria-label="Admin">
      <ul className="mx-auto flex w-full max-w-7xl gap-1 overflow-x-auto px-2 sm:px-4">
        {LINKS.filter(({ area }) => area === null || canUse(role, area)).map(({ href, title, icon: Icon }) => {
          const current = pathname !== null && isCurrent(href, pathname);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={current ? "page" : undefined}
                className={`-mb-px flex items-center gap-2 border-b-2 px-3 py-3 text-sm font-bold focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring ${
                  current ? "border-primary text-brand" : "border-transparent text-muted-foreground hover:text-brand"
                }`}
              >
                <Icon className="size-4" aria-hidden="true" />
                {title}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export default function AdminNav({ role }: { role: StaffRole | null }) {
  return <AdminNavLinks pathname={usePathname()} role={role} />;
}
