import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, Plus } from "lucide-react";
import { Loading, PageHeading, Skeleton } from "@/app/(shop)/account/account-ui";
import { primaryButtonClass } from "@/app/components/forms/styles";
import { loadAdmin } from "@/app/lib/admin";
import { adminProductCounts, latestAdminProducts } from "@/app/lib/admin-products";
import { isDatabaseUnavailable } from "@/app/lib/db";
import { AdminUnavailable, formatDate, PriceText, ProductThumb, StatusBadge } from "./admin-ui";

// In full: the layout's " | Kritayum admin" only reaches the pages in folders below it
export const metadata: Metadata = { title: { absolute: "Overview | Kritayum admin" } };

// The heading shows at once; the numbers load in behind it
export const instant = true;

const LATEST = 5;

async function readOverview() {
  try {
    const [counts, latest] = await Promise.all([adminProductCounts(), latestAdminProducts(LATEST)]);
    return { counts, latest };
  } catch (error) {
    if (isDatabaseUnavailable(error)) return null;
    throw error;
  }
}

async function Overview() {
  const admin = await loadAdmin("/v1/admin");
  const overview = admin && (await readOverview());
  if (!overview) return <AdminUnavailable />;
  const { counts, latest } = overview;

  const stats = [
    { label: "In the shop", value: counts.visible, href: "/v1/admin/products?status=visible" },
    { label: "Hidden", value: counts.hidden, href: "/v1/admin/products?status=hidden" },
    { label: "With a discount", value: counts.onSale, href: "/v1/admin/products?status=on-sale" },
    { label: "All products", value: counts.total, href: "/v1/admin/products" },
  ];

  return (
    <>
      <h2 className="sr-only">Products</h2>
      <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {stats.map((stat) => (
          <li key={stat.label}>
            <Link
              href={stat.href}
              className="block h-full rounded-2xl border bg-card p-5 hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <span className="block text-3xl font-bold text-brand">{stat.value}</span>
              <span className="mt-1 block text-sm text-muted-foreground">{stat.label}</span>
            </Link>
          </li>
        ))}
      </ul>

      {counts.total === 0 ? (
        <section aria-labelledby="no-products" className="mt-8 rounded-2xl border border-dashed p-6 sm:p-8">
          <h2 id="no-products" className="text-xl font-bold text-brand">
            No products yet
          </h2>
          <p className="mt-2 max-w-prose text-muted-foreground">
            Until you add your first product, the home page shows sample products so you can see how it looks. They
            go away as soon as you add one.
          </p>
          <Link href="/v1/admin/products/new" className={`${primaryButtonClass} mt-5 inline-flex`}>
            <Plus className="size-5" aria-hidden="true" />
            Add your first product
          </Link>
        </section>
      ) : (
        <section aria-labelledby="latest-products" className="mt-10">
          <div className="flex items-end justify-between gap-4">
            <h2 id="latest-products" className="text-xl font-bold text-brand">
              Latest products
            </h2>
            <Link href="/v1/admin/products" className="flex items-center gap-1 text-sm font-bold text-brand hover:underline">
              See all products
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
          <ul className="mt-4 divide-y rounded-2xl border bg-card">
            {latest.map((product) => (
              <li key={product.id}>
                <Link
                  href={`/v1/admin/products/${product.id}`}
                  className="flex items-center gap-4 px-4 py-3 hover:bg-primary/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:px-5"
                >
                  <ProductThumb images={product.images} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">{product.name}</span>
                    <span className="block text-sm text-muted-foreground">Added {formatDate(product.createdAt)}</span>
                  </span>
                  <span className="hidden text-sm sm:block">
                    <PriceText price={product.price} mrp={product.mrp} />
                  </span>
                  <StatusBadge visible={product.visible} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function OverviewSkeleton() {
  return (
    <Loading label="Loading the overview…">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-24 rounded-2xl" />
        ))}
      </div>
      <Skeleton className="mt-10 h-7 w-48" />
      <Skeleton className="mt-4 h-64 rounded-2xl" />
    </Loading>
  );
}

export default function AdminOverviewPage() {
  return (
    <>
      <PageHeading
        title="Overview"
        description="Your shop's products at a glance."
        action={
          <Link href="/v1/admin/products/new" className={primaryButtonClass}>
            <Plus className="size-5" aria-hidden="true" />
            Add product
          </Link>
        }
      />
      <div className="mt-8">
        <Suspense fallback={<OverviewSkeleton />}>
          <Overview />
        </Suspense>
      </div>
    </>
  );
}
