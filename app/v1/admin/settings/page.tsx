import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading, PageHeading, SectionSkeleton } from "@/app/(shop)/account/account-ui";
import { loadAdmin } from "@/app/lib/admin";
import { blockedNetworks } from "@/app/lib/code-guard";
import { isDatabaseUnavailable } from "@/app/lib/db";
import { getShopSettings } from "@/app/lib/shop-settings";
import { AdminUnavailable, formatDateTime } from "../admin-ui";
import BlockedNetworks from "./blocked-networks";
import StoreDetailsForm from "./store-details-form";

export const metadata: Metadata = { title: "Settings" };

export const instant = true;

async function Settings() {
  const admin = await loadAdmin("/v1/admin/settings");
  if (!admin) return <AdminUnavailable />;
  const loaded = await Promise.all([getShopSettings(), blockedNetworks()]).catch((error: unknown) => {
    if (isDatabaseUnavailable(error)) return null;
    throw error;
  });
  if (!loaded) return <AdminUnavailable />;
  const [{ cancellationCharge, ...details }, blocked] = loaded;
  return (
    <div className="space-y-6">
      <StoreDetailsForm details={details} cancellationCharge={cancellationCharge} />
      <BlockedNetworks
        networks={blocked.map(({ network, blockedAt, note }) => ({ network, blockedOn: formatDateTime(blockedAt), note }))}
      />
    </div>
  );
}

export default function SettingsPage() {
  return (
    <>
      <PageHeading
        title="Settings"
        description="The shop's own details, and networks blocked from getting sign-in codes. The policy pages and Contact us show what's filled in and leave out the rest."
      />
      <div className="mt-8">
        <Suspense
          fallback={
            <Loading label="Loading the settings…" className="space-y-6">
              <SectionSkeleton rows={3} />
              <SectionSkeleton rows={2} />
              <SectionSkeleton rows={1} />
            </Loading>
          }
        >
          <Settings />
        </Suspense>
      </div>
    </>
  );
}
