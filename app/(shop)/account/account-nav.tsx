"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { ACCOUNT_SECTIONS, OVERVIEW_SECTION } from "./account-sections";
import SignOutButton from "./sign-out-button";

const NAV_LINKS = [OVERVIEW_SECTION, ...ACCOUNT_SECTIONS];

// A side menu on large screens. On smaller ones the overview lists every section,
// so the other pages just lead back to it.
export default function AccountNav() {
  return <AccountNavLinks pathname={usePathname()} />;
}

// The menu, with the page it's on marked. pathname is null before the page's address is known: an
// order's page, whose address has its number in it, is built on each visit, and until then the menu
// shows with nothing marked (see layout.tsx).
export function AccountNavLinks({ pathname }: { pathname: string | null }) {
  return (
    <>
      {pathname !== null && pathname !== OVERVIEW_SECTION.href && (
        <Link
          href={OVERVIEW_SECTION.href}
          className="-ml-1 mb-6 inline-flex items-center gap-1 py-1 text-sm font-bold text-brand hover:underline lg:hidden"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          Your account
        </Link>
      )}

      <nav aria-label="Your account" className="hidden lg:block">
        <div className="sticky top-below-header">
          <p className="px-3 text-xs font-bold tracking-[0.2em] text-muted-foreground uppercase">Your account</p>
          <ul className="mt-3 space-y-1">
            {NAV_LINKS.map(({ href, title, icon: Icon }) => {
              // An order's page is part of Orders; the overview is only itself
              const current =
                pathname !== null && (pathname === href || (href !== OVERVIEW_SECTION.href && pathname.startsWith(`${href}/`)));
              return (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={current ? "page" : undefined}
                    className={`flex items-center gap-3 rounded-xl px-3 py-2.5 focus-visible:outline-2 focus-visible:outline-ring ${
                      current ? "bg-primary font-bold text-primary-foreground" : "hover:bg-primary/5"
                    }`}
                  >
                    <Icon className="size-5 shrink-0" aria-hidden="true" />
                    {title}
                  </Link>
                </li>
              );
            })}
          </ul>
          <div className="mt-4 border-t pt-2">
            <SignOutButton variant="menu" />
          </div>
        </div>
      </nav>
    </>
  );
}
