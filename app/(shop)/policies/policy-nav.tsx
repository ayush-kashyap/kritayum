"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { POLICY_PAGES } from "./policy-links";

// The policies' menu: a row of pills that scrolls sideways on phones, a list beside the page on wide
// screens. pathname is null while the address isn't known yet, which marks no page as current.
export function PolicyNavLinks({ pathname }: { pathname: string | null }) {
  return (
    <nav aria-label="Policies">
      <p className="hidden text-sm font-bold tracking-[0.2em] text-muted-foreground uppercase lg:block">Policies</p>
      <ul className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 sm:-mx-8 sm:px-8 lg:mx-0 lg:mt-4 lg:flex-col lg:gap-1 lg:overflow-visible lg:px-0 lg:pb-0">
        {POLICY_PAGES.map(({ href, short, icon: Icon }) => {
          const current = pathname === href;
          return (
            <li key={href} className="shrink-0">
              <Link
                href={href}
                aria-current={current ? "page" : undefined}
                className={`flex items-center gap-2.5 rounded-full border px-4 py-2 text-sm font-bold whitespace-nowrap lg:rounded-xl lg:border-transparent lg:px-3 lg:py-2.5 ${
                  current
                    ? "border-primary bg-primary text-primary-foreground lg:bg-primary/10 lg:text-brand"
                    : "border-primary/40 text-brand hover:bg-primary/5"
                }`}
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                {short}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export default function PolicyNav() {
  return <PolicyNavLinks pathname={usePathname()} />;
}
