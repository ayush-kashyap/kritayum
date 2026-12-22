import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { findPreference, maskEmail } from "@/app/lib/admin-emails";
import { isDatabaseUnavailable } from "@/app/lib/db";
import { SUPPORT_EMAIL } from "@/app/lib/site";
import { Loading, Skeleton } from "../../account/account-ui";
import RetryButton from "../../account/retry-button";
import UnsubscribeChoice from "./unsubscribe-choice";

// Where the Unsubscribe link at the foot of every email written in the admin panel leads
export const metadata: Metadata = {
  title: "Email preferences | Kritayum",
  robots: { index: false, follow: false },
};

async function Choice({ params }: { params: PageProps<"/unsubscribe/[token]">["params"] }) {
  const { token } = await params;
  let found: Awaited<ReturnType<typeof findPreference>>;
  try {
    found = await findPreference(token);
  } catch (error) {
    if (!isDatabaseUnavailable(error)) throw error;
    return (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-destructive/40 bg-destructive/5 p-5">
        <p className="text-destructive">We can&apos;t load this right now. Please try again in a moment.</p>
        <RetryButton />
      </div>
    );
  }
  if (!found) {
    return (
      <div className="rounded-2xl border bg-card p-6 sm:p-8">
        <h1 className="text-2xl font-bold text-brand sm:text-3xl">This link doesn&apos;t work</h1>
        <p className="mt-3 text-muted-foreground">
          It may have been copied only in part. Use the Unsubscribe link in one of our emails, or write to{" "}
          <a href={`mailto:${SUPPORT_EMAIL}`} className="font-bold text-brand underline underline-offset-4">
            {SUPPORT_EMAIL}
          </a>{" "}
          and we&apos;ll stop them for you.
        </p>
        <Link href="/" className="mt-6 inline-block font-bold text-brand underline underline-offset-4">
          Go to the shop
        </Link>
      </div>
    );
  }
  return <UnsubscribeChoice token={token} email={maskEmail(found.email)} unsubscribed={found.unsubscribed} />;
}

export default function UnsubscribePage({ params }: PageProps<"/unsubscribe/[token]">) {
  return (
    <main className="mx-auto w-full max-w-xl px-5 pt-10 pb-20 sm:px-8 lg:pt-16">
      <Suspense
        fallback={
          <Loading label="Loading…">
            <div className="rounded-2xl border bg-card p-6 sm:p-8">
              <Skeleton className="h-9 w-72 max-w-full" />
              <Skeleton className="mt-4 h-5 w-full" />
              <Skeleton className="mt-2 h-5 w-2/3" />
              <Skeleton className="mt-6 h-12 w-40 rounded-xl" />
            </div>
          </Loading>
        }
      >
        <Choice params={params} />
      </Suspense>
    </main>
  );
}
