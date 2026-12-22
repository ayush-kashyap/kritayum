import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountUnavailable, Loading, PageHeading, SectionSkeleton } from "../account-ui";
import { loadAccount } from "../load-account";
import EmailForm from "./email-form";
import ProfileForm from "./profile-form";

export const metadata: Metadata = {
  title: "Account center | Kritayum",
  robots: { index: false },
};

// The heading shows at once; the forms load in behind it
export const instant = true;

async function AccountForms() {
  const account = await loadAccount("/account/settings");
  if (!account) return <AccountUnavailable />;
  return (
    <>
      <ProfileForm account={account} />
      <EmailForm email={account.email} />
    </>
  );
}

export default function AccountCenterPage() {
  return (
    <>
      <PageHeading title="Account center" description="Update your personal details and change your email address." />
      <div className="mt-8 space-y-6">
        <Suspense
          fallback={
            <Loading label="Loading your details…" className="space-y-6">
              <SectionSkeleton rows={4} />
              <SectionSkeleton rows={1} />
            </Loading>
          }
        >
          <AccountForms />
        </Suspense>
      </div>
    </>
  );
}
