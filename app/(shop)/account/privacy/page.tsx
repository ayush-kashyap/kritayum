import type { Metadata } from "next";
import Link from "next/link";
import { Database } from "lucide-react";
import { Suspense } from "react";
import { hasOrderUnderway, ORDER_UNDERWAY } from "@/app/lib/account-deletion";
import { isDatabaseUnavailable } from "@/app/lib/db";
import { countOrders } from "@/app/lib/orders";
import { AccountUnavailable, Loading, PageHeading, Section, SectionSkeleton, formatPhone } from "../account-ui";
import { loadAccount } from "../load-account";
import DeleteAccount from "./delete-account";

export const metadata: Metadata = {
  title: "Privacy center | Kritayum",
  robots: { index: false },
};

// The heading shows at once; what's stored loads in behind it
export const instant = true;

const linkClass = "font-bold text-brand underline underline-offset-4 hover:opacity-80";

async function PrivacyDetails() {
  const account = await loadAccount("/account/privacy");
  if (!account) return <AccountUnavailable />;
  let orderCount: number;
  let orderUnderway: boolean;
  try {
    [orderCount, orderUnderway] = await Promise.all([countOrders(account.id), hasOrderUnderway(account.id)]);
  } catch (error) {
    if (isDatabaseUnavailable(error)) return <AccountUnavailable />;
    throw error;
  }

  const addressCount = account.addresses.length;
  const kept = [
    {
      label: "Your details",
      value: [account.name, account.email, account.phone && formatPhone(account.phone), "gender", "date of birth"]
        .filter(Boolean)
        .join(", "),
      link: { href: "/account/settings", text: "Change in Account center" },
    },
    {
      label: "Delivery addresses",
      value: addressCount === 0 ? "None saved" : `${addressCount} saved ${addressCount === 1 ? "address" : "addresses"}`,
      link: { href: "/account/addresses", text: "Manage addresses" },
    },
    {
      label: "Orders",
      value:
        orderCount === 0
          ? "None placed"
          : `${orderCount} ${orderCount === 1 ? "order" : "orders"}, each with what you bought, what it cost, how you paid, where it was delivered and any return or replacement you asked for`,
      link: orderCount > 0 ? { href: "/account/orders", text: "See your orders" } : undefined,
    },
    {
      label: "Signed-in devices",
      value:
        "A sign-in cookie on each device you use, which lasts 30 days or until you sign out. We keep only a scrambled copy that can't be used to sign in.",
    },
    {
      label: "Password",
      value: account.passwordSetAt
        ? "Kept only in scrambled form that can't be turned back into your password."
        : "Not created yet.",
      link: { href: "/account/settings#password", text: "Change in Account center" },
    },
    {
      label: "Sign-in codes",
      value: "Kept only in scrambled form, and removed soon after they expire.",
    },
  ];

  return (
    <>
      <Section
        icon={Database}
        title="What we keep"
        description="Everything stored with your account."
        headingId="what-we-keep"
      >
        <dl className="divide-y rounded-xl border bg-background/60">
          {kept.map((item) => (
            <div key={item.label} className="grid gap-1 px-4 py-4 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-4">
              <dt className="font-bold">{item.label}</dt>
              <dd className="text-foreground/80">
                <span className="wrap-break-word">{item.value}</span>
                {item.link && (
                  <Link href={item.link.href} className={`${linkClass} mt-1 block w-fit text-sm`}>
                    {item.link.text}
                  </Link>
                )}
              </dd>
            </div>
          ))}
        </dl>
      </Section>
      <DeleteAccount email={account.email} blocked={orderUnderway ? ORDER_UNDERWAY : null} />
    </>
  );
}

export default function PrivacyCenterPage() {
  return (
    <>
      <PageHeading title="Privacy center" description="See what Kritayum keeps about you, and delete your account if you want to." />
      <div className="mt-8 space-y-6">
        <Suspense
          fallback={
            <Loading label="Loading your details…" className="space-y-6">
              <SectionSkeleton rows={2} />
              <SectionSkeleton rows={1} />
            </Loading>
          }
        >
          <PrivacyDetails />
        </Suspense>
      </div>
    </>
  );
}
