import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, CircleAlert } from "lucide-react";
import { Loading, PageHeading, Skeleton } from "@/app/(shop)/account/account-ui";
import { loadAdmin } from "@/app/lib/admin";
import { ADMIN_AREAS, AREA_LABELS, canUse, ROLES, type AdminArea, type StaffRole } from "@/app/lib/staff-roles";
import { AdminUnavailable } from "./admin-ui";
import { CouponsSection, EmailsSection, hasShopCards, OrdersSection, ProductsSection, SectionSkeleton, ShopCards } from "./dashboard";

// In full: the layout's " | Kritayum admin" only reaches the pages in folders below it
export const metadata: Metadata = { title: { absolute: "Overview | Kritayum admin" } };

// The heading shows at once; the numbers load in behind it
export const instant = true;

// Where each part of the panel starts
const AREA_PATHS: Record<AdminArea, string> = {
  orders: "/v1/admin/orders",
  products: "/v1/admin/products",
  coupons: "/v1/admin/coupons",
  menu: "/v1/admin/menu",
  emails: "/v1/admin/emails",
  insights: "/v1/admin/insights",
  settings: "/v1/admin/settings",
  team: "/v1/admin/team",
};

// Who's signed in: their role, what it covers, and a note when a page they opened isn't part of it.
// viewing: a super admin viewing the panel as role.
function RoleCard({ role, denied, viewing }: { role: StaffRole; denied: AdminArea | null; viewing: boolean }) {
  const { label, description, areas } = ROLES[role];
  return (
    <section aria-labelledby="your-role" className="rounded-2xl border bg-card p-5 sm:p-6">
      {denied && (
        <p role="alert" className="mb-4 flex items-start gap-2 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {viewing ? (
            <>
              {label}, the role you&apos;re viewing the panel as, doesn&apos;t include {AREA_LABELS[denied]}.
            </>
          ) : (
            <>Your role doesn&apos;t include {AREA_LABELS[denied]}. Ask someone who manages the team if you need it.</>
          )}
        </p>
      )}
      <h2 id="your-role" className="text-lg font-bold text-brand">
        {viewing ? <>You&apos;re viewing the panel as {label}</> : <>You&apos;re signed in as {label}</>}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      <ul className="mt-4 flex flex-wrap gap-2">
        {areas.map((area) => (
          <li key={area}>
            <Link
              href={AREA_PATHS[area]}
              className="inline-flex items-center gap-1 rounded-full border border-primary/40 px-3 py-1.5 text-sm font-bold text-brand hover:border-primary focus-visible:outline-2 focus-visible:outline-ring"
            >
              {AREA_LABELS[area]}
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

async function Overview({ searchParams }: { searchParams: PageProps<"/v1/admin">["searchParams"] }) {
  const { denied: asked } = await searchParams;
  const denied = ADMIN_AREAS.find((area) => area === asked) ?? null;
  const admin = await loadAdmin(null, denied ? `/v1/admin?denied=${denied}` : "/v1/admin");
  if (!admin) return <AdminUnavailable />;
  const { role } = admin;
  // One section per part of the panel the role includes; each loads on its own
  return (
    <div className="space-y-10">
      <RoleCard role={role} denied={denied} viewing={role !== admin.realRole} />
      {canUse(role, "orders") && (
        <Suspense fallback={<SectionSkeleton />}>
          <OrdersSection role={role} />
        </Suspense>
      )}
      {canUse(role, "products") && (
        <Suspense fallback={<SectionSkeleton />}>
          <ProductsSection role={role} />
        </Suspense>
      )}
      {canUse(role, "coupons") && (
        <Suspense fallback={<SectionSkeleton />}>
          <CouponsSection role={role} />
        </Suspense>
      )}
      {canUse(role, "emails") && (
        <Suspense fallback={<SectionSkeleton />}>
          <EmailsSection role={role} />
        </Suspense>
      )}
      {hasShopCards(role) && (
        <Suspense fallback={<SectionSkeleton />}>
          <ShopCards role={role} />
        </Suspense>
      )}
    </div>
  );
}

function OverviewSkeleton() {
  return (
    <Loading label="Loading the overview…">
      <Skeleton className="h-36 rounded-2xl" />
      <div className="mt-10">
        <SectionSkeleton />
      </div>
    </Loading>
  );
}

export default function AdminOverviewPage({ searchParams }: PageProps<"/v1/admin">) {
  return (
    <>
      <PageHeading title="Overview" description="Your shop at a glance: the parts your role includes." />
      <div className="mt-8">
        <Suspense fallback={<OverviewSkeleton />}>
          <Overview searchParams={searchParams} />
        </Suspense>
      </div>
    </>
  );
}
