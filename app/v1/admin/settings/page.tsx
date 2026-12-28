import type { Metadata } from "next";
import { Suspense } from "react";
import { CircleAlert } from "lucide-react";
import { Loading, PageHeading, SectionSkeleton } from "@/app/(shop)/account/account-ui";
import { loadAdmin } from "@/app/lib/admin";
import { isDatabaseUnavailable } from "@/app/lib/db";
import { getShopSettings } from "@/app/lib/shop-settings";
import { canUse } from "@/app/lib/staff-roles";
import { missingLaunchDetails } from "@/app/lib/store-details";
import { AdminUnavailable } from "../admin-ui";
import StoreDetailsForm from "./store-details-form";

export const metadata: Metadata = { title: "Settings" };

export const instant = true;

async function Settings() {
  const admin = await loadAdmin("settings", "/v1/admin/settings");
  if (!admin) return <AdminUnavailable />;
  const settings = await getShopSettings().catch((error: unknown) => {
    if (isDatabaseUnavailable(error)) return null;
    throw error;
  });
  if (!settings) return <AdminUnavailable />;
  const { cancellationCharge, ...details } = settings;
  const missing = missingLaunchDetails(details);
  return (
    <>
      {missing.length > 0 && (
        <p role="status" className="mb-6 flex items-start gap-2 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          Add your legal details before launch: {missing.join(", ")}.
        </p>
      )}
      <StoreDetailsForm details={details} cancellationCharge={cancellationCharge} canOpenOrders={canUse(admin.role, "orders")} />
    </>
  );
}

export default function SettingsPage() {
  return (
    <>
      <PageHeading title="Settings" />
      <div className="mt-8">
        <Suspense
          fallback={
            <Loading label="Loading the settings…" className="space-y-6">
              <SectionSkeleton rows={3} />
              <SectionSkeleton rows={2} />
            </Loading>
          }
        >
          <Settings />
        </Suspense>
      </div>
    </>
  );
}
