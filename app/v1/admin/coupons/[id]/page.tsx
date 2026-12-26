import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowRight } from "lucide-react";
import { Loading, PageHeading, SectionSkeleton, Skeleton } from "@/app/(shop)/account/account-ui";
import { OrderStatusBadge } from "@/app/(shop)/account/orders/order-ui";
import { loadAdmin } from "@/app/lib/admin";
import { findAdminCoupon } from "@/app/lib/admin-coupons";
import { formatRupees } from "@/app/lib/cart-rules";
import { getCategoryTree } from "@/app/lib/categories";
import { couponStatus, describeCoupon } from "@/app/lib/coupon-rules";
import { isDatabaseUnavailable } from "@/app/lib/db";
import { canUse } from "@/app/lib/staff-roles";
import { AdminUnavailable, BackLink, formatDate, formatDateTime } from "../../admin-ui";
import CouponForm from "../coupon-form";
import { CouponStatusBadge, usesText } from "../coupon-ui";
import DeleteCoupon from "../delete-coupon";

export const metadata: Metadata = { title: "Edit coupon" };

// The back link shows at once; the coupon loads in behind it
export const instant = true;

async function readCoupon(id: string, withOrders: boolean) {
  try {
    const [found, tree] = await Promise.all([findAdminCoupon(id, { withOrders }), getCategoryTree()]);
    return { found, tree };
  } catch (error) {
    if (isDatabaseUnavailable(error)) return null;
    throw error;
  }
}

async function EditCoupon({ params }: PageProps<"/v1/admin/coupons/[id]">) {
  const { id } = await params;
  const admin = await loadAdmin("coupons", `/v1/admin/coupons/${id}`);
  // The orders that used it only for roles that include Orders
  const read = admin && (await readCoupon(id, canUse(admin.role, "orders")));
  if (!read) return <AdminUnavailable />;
  const { found, tree } = read;
  if (!found) notFound();
  const { coupon, products, orders } = found;

  const stats = [
    { label: "Used", value: usesText(coupon) },
    { label: "Taken off in all", value: formatRupees(coupon.discountGiven) },
    { label: "Last used", value: coupon.lastUsedAt ? formatDate(coupon.lastUsedAt) : "Not yet" },
  ];

  return (
    <>
      <PageHeading
        title={coupon.code}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <CouponStatusBadge status={couponStatus(coupon)} />
            <span>
              {describeCoupon(coupon)} · Added {formatDate(coupon.createdAt)} · Updated {formatDate(coupon.updatedAt)}
            </span>
          </span>
        }
      />

      <ul className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
        {stats.map((stat) => (
          <li key={stat.label} className="rounded-2xl border bg-card p-5">
            <span className="block text-2xl font-bold text-brand">{stat.value}</span>
            <span className="mt-1 block text-sm text-muted-foreground">{stat.label}</span>
          </li>
        ))}
      </ul>

      {orders.length > 0 && (
        <section aria-labelledby="coupon-orders" className="mt-8">
          <div className="flex items-end justify-between gap-4">
            <h2 id="coupon-orders" className="text-xl font-bold text-brand">
              Latest orders with it
            </h2>
            <Link
              href={`/v1/admin/orders?q=${encodeURIComponent(coupon.code)}`}
              className="flex items-center gap-1 text-sm font-bold text-brand hover:underline"
            >
              See all
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
          <ul className="mt-4 divide-y rounded-2xl border bg-card">
            {orders.map((order) => (
              <li key={order.number}>
                <Link
                  href={`/v1/admin/orders/${order.number}`}
                  className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-primary/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:px-5"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold text-brand">{order.number}</span>
                    <span className="block truncate text-sm text-muted-foreground">
                      {order.name} · {formatDateTime(order.placedAt)}
                    </span>
                  </span>
                  <span className="text-sm whitespace-nowrap">
                    {formatRupees(order.total)} <span className="text-muted-foreground">(−{formatRupees(order.discount)})</span>
                  </span>
                  <OrderStatusBadge status={order.status} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-8 space-y-8">
        {/* A fresh form for each coupon, so moving between coupons never keeps another's changes */}
        <CouponForm key={coupon.id} coupon={coupon} products={products} categories={tree} />
        <DeleteCoupon id={coupon.id} code={coupon.code} />
      </div>
    </>
  );
}

export default function EditCouponPage(props: PageProps<"/v1/admin/coupons/[id]">) {
  return (
    <>
      <BackLink href="/v1/admin/coupons">All coupons</BackLink>
      <Suspense
        fallback={
          <Loading label="Loading the coupon…">
            <Skeleton className="h-10 w-64 max-w-full" />
            <Skeleton className="mt-3 h-5 w-80 max-w-full" />
            <div className="mt-8 space-y-6">
              <SectionSkeleton rows={2} />
              <SectionSkeleton rows={2} />
            </div>
          </Loading>
        }
      >
        <EditCoupon {...props} />
      </Suspense>
    </>
  );
}
