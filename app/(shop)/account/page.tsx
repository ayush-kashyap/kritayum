import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Suspense } from "react";
import { ACCOUNT_SECTIONS } from "./account-sections";
import { AccountUnavailable, Loading, Skeleton } from "./account-ui";
import { loadAccount, type Account } from "./load-account";
import SignOutButton from "./sign-out-button";

export const metadata: Metadata = {
  title: "Your account | Kritayum",
  robots: { index: false },
};

// The cards show at once; the greeting and the lines about what's saved load in behind them
export const instant = true;

// Up to two letters from the name, for the round badge
function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join("");
}

// A line under a card about what's saved there now
function summaryFor(href: string, account: Account) {
  if (href === "/account/addresses") {
    const count = account.addresses.length;
    if (count === 0) return "No addresses saved yet";
    const home = account.addresses.find((address) => address.isDefault) ?? account.addresses[0];
    return `${count} saved · default in ${home.city}`;
  }
  if (href === "/account/settings") return account.email;
  return null;
}

const HAS_SUMMARY = new Set(["/account/addresses", "/account/settings"]);

async function Greeting() {
  const account = await loadAccount("/account");
  if (!account) return <AccountUnavailable title="Your account" />;
  return (
    <div className="flex items-center gap-4 sm:gap-5">
      <span
        aria-hidden="true"
        className="flex size-14 shrink-0 items-center justify-center rounded-full bg-primary text-xl font-bold text-primary-foreground sm:size-16 sm:text-2xl"
      >
        {initials(account.name)}
      </span>
      <div className="min-w-0">
        <p className="text-sm text-muted-foreground">Your account</p>
        <h1 className="text-3xl font-bold wrap-break-word text-brand sm:text-4xl">
          Hello, {account.name.split(/\s+/)[0]}
        </h1>
      </div>
    </div>
  );
}

function GreetingSkeleton() {
  return (
    <Loading label="Loading your account…" className="flex items-center gap-4 sm:gap-5">
      <Skeleton className="size-14 shrink-0 rounded-full sm:size-16" />
      <div className="min-w-0 flex-1">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="mt-2 h-9 w-56 max-w-full sm:h-10" />
      </div>
    </Loading>
  );
}

async function CardSummary({ href }: { href: string }) {
  const account = await loadAccount("/account");
  const summary = account && summaryFor(href, account);
  if (!summary) return null;
  return <span className="mt-3 block truncate text-sm font-bold text-foreground/80">{summary}</span>;
}

async function SignedInAs() {
  const account = await loadAccount("/account");
  if (!account) return null;
  return (
    <p className="text-sm text-muted-foreground">
      Signed in as <span className="font-bold text-foreground">{account.email}</span>
    </p>
  );
}

export default function AccountPage() {
  return (
    <>
      <Suspense fallback={<GreetingSkeleton />}>
        <Greeting />
      </Suspense>

      <h2 id="account-sections" className="sr-only">
        Account sections
      </h2>
      <ul aria-labelledby="account-sections" className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {ACCOUNT_SECTIONS.map(({ href, title, description, icon: Icon }) => (
          <li key={href}>
            <Link
              href={href}
              className="group flex h-full items-start gap-4 rounded-2xl border bg-card p-5 hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:p-6"
            >
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-brand">
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-lg font-bold text-brand">{title}</span>
                <span className="mt-1 block text-muted-foreground">{description}</span>
                {HAS_SUMMARY.has(href) && (
                  <Suspense fallback={<Skeleton className="mt-3 h-4 w-40 max-w-full" />}>
                    <CardSummary href={href} />
                  </Suspense>
                )}
              </span>
              <ChevronRight
                className="mt-3 size-5 shrink-0 text-muted-foreground group-hover:translate-x-0.5 group-hover:text-brand motion-safe:transition-transform"
                aria-hidden="true"
              />
            </Link>
          </li>
        ))}
      </ul>

      {/* Large screens have this in the side menu */}
      <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t pt-6 lg:hidden">
        <Suspense fallback={<Skeleton className="h-4 w-64 max-w-full" />}>
          <SignedInAs />
        </Suspense>
        <SignOutButton />
      </div>
    </>
  );
}
