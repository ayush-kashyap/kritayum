import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CopyPlus, Eye, Users } from "lucide-react";
import { Loading, PageHeading, Section, SectionSkeleton, Skeleton } from "@/app/(shop)/account/account-ui";
import { secondaryButtonClass } from "@/app/components/forms/styles";
import { loadAdmin } from "@/app/lib/admin";
import { findSentEmail, type SentEmailDetails } from "@/app/lib/admin-emails";
import { isDatabaseUnavailable } from "@/app/lib/db";
import { senderAddress } from "@/app/lib/mail";
import { AdminUnavailable, BackLink, formatDateTime } from "../../admin-ui";
import EmailPreview from "../email-preview";
import { audienceLabel, EmailStatusBadge } from "../email-ui";
import { KeepUpdating, SendToTheRest } from "./send-actions";

export const metadata: Metadata = { title: "Email" };

export const instant = true;

// Most recipients a page lists; the counts above always cover everyone
const SHOWN = 500;

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

async function readEmail(id: string) {
  try {
    return { email: await findSentEmail(id) };
  } catch (error) {
    if (isDatabaseUnavailable(error)) return null;
    throw error;
  }
}

const RECIPIENT_STATUS = {
  sent: { label: "Sent", className: "text-brand" },
  failed: { label: "Didn't go", className: "font-bold text-destructive" },
  pending: { label: "Waiting", className: "text-muted-foreground" },
  skipped: { label: "Unsubscribed", className: "text-muted-foreground" },
} as const;

// What happened, said once just after sending
function SentNote({ email }: { email: SentEmailDetails }) {
  const reachable = email.total - email.skipped;
  const left = email.skipped > 0 ? ` ${email.skipped} who unsubscribed ${email.skipped === 1 ? "was" : "were"} left out.` : "";
  if (email.status === "sent") {
    return (
      <p role="status" className="mt-6 rounded-xl border bg-card px-4 py-3">
        Sent to {email.sent} {email.sent === 1 ? "person" : "people"}.{left}
      </p>
    );
  }
  if (email.status === "sending") return null;
  return (
    <p role="alert" className="mt-6 rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-destructive">
      {email.sent === 0 ? "It wasn't sent." : `Sent to ${email.sent} of ${reachable}.`} See why below.
    </p>
  );
}

async function EmailDetails({ params, searchParams }: PageProps<"/v1/admin/emails/[id]">) {
  const { id } = await params;
  const justSent = one((await searchParams).sent) === "1";
  const admin = await loadAdmin("emails", `/v1/admin/emails/${id}`);
  const found = admin && (await readEmail(id));
  if (!found) return <AdminUnavailable />;
  const { email } = found;
  if (!email) notFound();

  const order = { failed: 0, pending: 1, skipped: 2, sent: 3 } as const;
  const people = [...email.recipients].sort((a, b) => order[a.status] - order[b.status]);
  const notReached = email.failed + email.pending;
  const canSendAgain = notReached > 0 && email.status !== "sending";
  // Why it didn't go, each reason once with how many it stopped
  const reasons = new Map<string, number>();
  for (const person of email.recipients) {
    if (person.status === "failed") reasons.set(person.error ?? "Unknown", (reasons.get(person.error ?? "Unknown") ?? 0) + 1);
  }
  if (email.status === "stalled" && email.pending > 0) reasons.set("Sending stopped part way, before these were sent.", email.pending);
  const shownAs = email.recipients.find((person) => person.status === "sent") ?? email.recipients[0];

  return (
    <>
      <PageHeading
        title={email.subject}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <EmailStatusBadge status={email.status} />
            <span>
              {formatDateTime(email.createdAt)} · to{" "}
              {email.audience === "customers" ? "all customers" : audienceLabel(email, email.recipients[0]?.email)} · by {email.sentBy}
            </span>
          </span>
        }
        action={
          <Link href={`/v1/admin/emails/new?from=${email.id}`} className={secondaryButtonClass}>
            <CopyPlus className="size-5" aria-hidden="true" />
            Use as a new email
          </Link>
        }
      />
      {justSent && <SentNote email={email} />}
      {email.status === "sending" && (
        <p role="status" className="mt-6 rounded-xl border bg-card px-4 py-3">
          Still sending: {email.sent} of {email.total - email.skipped} sent so far. This page keeps up by itself.
          <KeepUpdating />
        </p>
      )}

      <div className="mt-8 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_34rem] xl:items-start">
        <Section icon={Users} title="Who got it" headingId="email-people">
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {(
              [
                ["Sent", email.sent],
                ["Didn't go", email.failed],
                ["Waiting", email.pending],
                ["Unsubscribed", email.skipped],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="rounded-xl border bg-background px-4 py-3">
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className={`text-2xl font-bold ${label === "Didn't go" && value > 0 ? "text-destructive" : "text-brand"}`}>{value}</dd>
              </div>
            ))}
          </dl>

          {canSendAgain && (
            <div className="mt-6 rounded-xl border border-destructive/40 bg-destructive/5 p-4">
              <h3 className="font-bold text-destructive">It didn&apos;t reach {notReached === 1 ? "1 person" : `${notReached} people`}</h3>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                {[...reasons].map(([reason, count]) => (
                  <li key={reason}>
                    {reason} <span className="text-muted-foreground">({count})</span>
                  </li>
                ))}
              </ul>
              <div className="mt-4">
                <SendToTheRest id={email.id} count={notReached} />
              </div>
            </div>
          )}

          <div className="relative mt-6 overflow-x-auto rounded-xl border">
            <table className="w-full min-w-[32rem] text-left text-sm">
              <caption className="sr-only">Everyone it was for, problems first</caption>
              <thead className="border-b text-xs tracking-wider text-muted-foreground uppercase">
                <tr>
                  <th scope="col" className="px-4 py-2.5 font-bold">Person</th>
                  <th scope="col" className="px-4 py-2.5 font-bold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {people.slice(0, SHOWN).map((person) => (
                  <tr key={person.email}>
                    <td className="px-4 py-2.5">
                      <span className="block max-w-xs truncate font-bold">{person.email}</span>
                      {person.name && <span className="block max-w-xs truncate text-muted-foreground">{person.name}</span>}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className={RECIPIENT_STATUS[person.status].className}>{RECIPIENT_STATUS[person.status].label}</span>
                      {person.status === "failed" && person.error && (
                        <span className="block max-w-sm text-xs text-muted-foreground">{person.error}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {people.length > SHOWN && (
            <p className="mt-3 text-sm text-muted-foreground">
              Showing the first {SHOWN} of {people.length}, problems first.
            </p>
          )}
        </Section>

        <Section icon={Eye} title="The email" headingId="email-content">
          <EmailPreview
            content={email.content}
            person={{ name: shownAs?.name ?? null, customer: shownAs?.customer ?? false, unsubscribeUrl: null }}
            from={email.from ?? senderAddress()}
            caption={shownAs ? `As ${shownAs.email} got it.` : "As it was sent."}
          />
        </Section>
      </div>
    </>
  );
}

export default function EmailPage(props: PageProps<"/v1/admin/emails/[id]">) {
  return (
    <>
      <BackLink href="/v1/admin/emails">All emails</BackLink>
      <Suspense
        fallback={
          <Loading label="Loading the email…">
            <Skeleton className="h-10 w-80 max-w-full" />
            <Skeleton className="mt-3 h-5 w-64 max-w-full" />
            <div className="mt-8 space-y-6">
              <SectionSkeleton rows={2} />
            </div>
          </Loading>
        }
      >
        <EmailDetails {...props} />
      </Suspense>
    </>
  );
}
