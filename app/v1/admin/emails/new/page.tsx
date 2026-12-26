import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading, PageHeading, SectionSkeleton } from "@/app/(shop)/account/account-ui";
import { loadAdmin } from "@/app/lib/admin";
import { audienceCounts, findSentEmail } from "@/app/lib/admin-emails";
import { isDatabaseUnavailable } from "@/app/lib/db";
import { emailSenders } from "@/app/lib/mail";
import { AdminUnavailable, BackLink } from "../../admin-ui";
import EmailComposer, { type ComposerStart } from "../email-composer";

export const metadata: Metadata = { title: "New email" };

export const instant = true;

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

async function readComposer(fromId: string) {
  try {
    const [counts, earlier] = await Promise.all([audienceCounts(), fromId ? findSentEmail(fromId) : null]);
    return { counts, earlier };
  } catch (error) {
    if (isDatabaseUnavailable(error)) return null;
    throw error;
  }
}

async function Composer({ searchParams }: { searchParams: PageProps<"/v1/admin/emails/new">["searchParams"] }) {
  // ?from=<id>: starts from an email sent before ("Use as a new email" on its page)
  const fromId = one((await searchParams).from);
  const admin = await loadAdmin("emails", fromId ? `/v1/admin/emails/new?from=${encodeURIComponent(fromId)}` : "/v1/admin/emails/new");
  const found = admin && (await readComposer(fromId));
  if (!admin || !found) return <AdminUnavailable />;
  const start: ComposerStart | undefined = found.earlier
    ? {
        content: found.earlier.content,
        audience: found.earlier.audience,
        from: found.earlier.from?.match(/<([^<>]+)>$/)?.[1] ?? found.earlier.from ?? undefined,
      }
    : undefined;
  return (
    <EmailComposer
      // A fresh composer for each starting point
      key={found.earlier?.id ?? "blank"}
      admin={{ email: admin.email, name: admin.name }}
      senders={emailSenders()}
      replyTo={process.env.MAIL_REPLY_TO?.trim() || null}
      customers={found.counts.customers}
      unsubscribedCustomers={found.counts.unsubscribedCustomers}
      start={start}
    />
  );
}

export default function NewEmailPage({ searchParams }: PageProps<"/v1/admin/emails/new">) {
  return (
    <>
      <BackLink href="/v1/admin/emails">All emails</BackLink>
      <PageHeading
        title="New email"
        description="Write it here and it's sent in the shop's email design, through Brevo. Check the preview, or send yourself a test first."
      />
      <div className="mt-8">
        <Suspense
          fallback={
            <Loading label="Loading the composer…" className="space-y-6">
              <SectionSkeleton rows={2} />
              <SectionSkeleton rows={3} />
            </Loading>
          }
        >
          <Composer searchParams={searchParams} />
        </Suspense>
      </div>
    </>
  );
}
