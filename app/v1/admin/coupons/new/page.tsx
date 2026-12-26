import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading, PageHeading, SectionSkeleton } from "@/app/(shop)/account/account-ui";
import { loadAdmin } from "@/app/lib/admin";
import { getCategoryTree } from "@/app/lib/categories";
import { AdminUnavailable, BackLink } from "../../admin-ui";
import CouponForm from "../coupon-form";

export const metadata: Metadata = { title: "New coupon" };

export const instant = true;

async function NewCouponForm() {
  const admin = await loadAdmin("coupons", "/v1/admin/coupons/new");
  if (!admin) return <AdminUnavailable />;
  return <CouponForm categories={await getCategoryTree()} />;
}

export default function NewCouponPage() {
  return (
    <>
      <BackLink href="/v1/admin/coupons">All coupons</BackLink>
      <PageHeading title="New coupon" description="Customers can use it as soon as it's added and its first day comes, unless you pause it." />
      <div className="mt-8">
        <Suspense
          fallback={
            <Loading label="Loading the form…" className="space-y-6">
              <SectionSkeleton rows={2} />
              <SectionSkeleton rows={2} />
            </Loading>
          }
        >
          <NewCouponForm />
        </Suspense>
      </div>
    </>
  );
}
