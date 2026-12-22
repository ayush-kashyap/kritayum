import type { Metadata } from "next";
import { Suspense } from "react";
import { locationSearchEnabled } from "@/app/lib/places";
import { AccountUnavailable, Loading, PageHeading, Skeleton } from "../account-ui";
import { loadAccount } from "../load-account";
import AddressBook from "./address-book";

export const metadata: Metadata = {
  title: "Addresses | Kritayum",
  robots: { index: false },
};

// The heading shows at once; the saved addresses load in behind it
export const instant = true;

const TITLE = "Addresses";
const DESCRIPTION = "Save the places you'd like your orders delivered. Your default address is picked first.";

async function SavedAddresses() {
  const account = await loadAccount("/account/addresses");
  if (!account) {
    return (
      <>
        <PageHeading title={TITLE} description={DESCRIPTION} />
        <div className="mt-8">
          <AccountUnavailable />
        </div>
      </>
    );
  }
  return (
    <AddressBook
      title={TITLE}
      description={DESCRIPTION}
      initialAddresses={account.addresses}
      name={account.name}
      phone={account.phone}
      locationSearch={locationSearchEnabled()}
    />
  );
}

function AddressesSkeleton() {
  return (
    <>
      <PageHeading title={TITLE} description={DESCRIPTION} />
      <Loading label="Loading your addresses…" className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
        {[0, 1].map((card) => (
          <div key={card} className="rounded-2xl border bg-card p-5 sm:p-6">
            <Skeleton className="h-6 w-40" />
            <Skeleton className="mt-3 h-4 w-full" />
            <Skeleton className="mt-2 h-4 w-3/4" />
            <Skeleton className="mt-2 h-4 w-1/2" />
            <Skeleton className="mt-5 h-4 w-32" />
          </div>
        ))}
      </Loading>
    </>
  );
}

export default function AddressesPage() {
  return (
    <Suspense fallback={<AddressesSkeleton />}>
      <SavedAddresses />
    </Suspense>
  );
}
