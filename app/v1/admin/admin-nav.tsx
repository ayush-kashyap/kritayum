"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, ListTree, Mail, Package, Settings, ShoppingBag, TicketPercent } from "lucide-react";

const LINKS = [
  { href: "/v1/admin", title: "Overview", icon: LayoutDashboard },
  { href: "/v1/admin/orders", title: "Orders", icon: ShoppingBag },
  { href: "/v1/admin/products", title: "Products", icon: Package },
  { href: "/v1/admin/coupons", title: "Coupons", icon: TicketPercent },
  { href: "/v1/admin/menu", title: "Menu", icon: ListTree },
  { href: "/v1/admin/emails", title: "Emails", icon: Mail },
  { href: "/v1/admin/settings", title: "Settings", icon: Settings },
];

const isCurrent = (href: string, pathname: string) =>
  href === "/v1/admin" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

// The panel's tabs. pathname is null while the page's address isn't known yet, which shows no tab as current.
export function AdminNavLinks({ pathname }: { pathname: string | null }) {
  return (
    <nav aria-label="Admin">
      <ul className="mx-auto flex w-full max-w-7xl gap-1 overflow-x-auto px-2 sm:px-4">
        {LINKS.map(({ href, title, icon: Icon }) => {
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

export default function AdminNav() {
  return <AdminNavLinks pathname={usePathname()} />;
}
