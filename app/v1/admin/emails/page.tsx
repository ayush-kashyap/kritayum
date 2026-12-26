import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Loading, PageHeading, Skeleton } from "@/app/(shop)/account/account-ui";
import { primaryButtonClass, secondaryButtonClass } from "@/app/components/forms/styles";
import { loadAdmin } from "@/app/lib/admin";
import { EMAILS_PAGE_SIZE, listSentEmails } from "@/app/lib/admin-emails";
import { isDatabaseUnavailable } from "@/app/lib/db";
import { emailSendingReady } from "@/app/lib/mail";
import { AdminUnavailable, formatDateTime } from "../admin-ui";
import { audienceLabel, EmailStatusBadge, resultLabel } from "./email-ui";

export const metadata: Metadata = { title: "Emails" };

// The heading shows at once; the list loads in behind it
export const instant = true;

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

async function readList(page: number) {
  try {
    return await listSentEmails(page);
  } catch (error) {
    if (isDatabaseUnavailable(error)) return null;
    throw error;
  }
}

const pageHref = (page: number) => (page > 1 ? `/v1/admin/emails?page=${page}` : "/v1/admin/emails");

async function EmailList({ searchParams }: { searchParams: PageProps<"/v1/admin/emails">["searchParams"] }) {
  const requested = Math.max(1, Number.parseInt(one((await searchParams).page), 10) || 1);
  const admin = await loadAdmin("emails", pageHref(requested));
  const list = admin && (await readList(requested));
  if (!list) return <AdminUnavailable />;
  const { emails, total, page, pageCount } = list;
  const first = (page - 1) * EMAILS_PAGE_SIZE + 1;

  return (
    <>
      {!emailSendingReady() && (
        <p className="mb-5 rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-destructive">
          Email sending isn&apos;t set up yet. Add the Brevo SMTP settings (SMTP_HOST, SMTP_USER, SMTP_PASS) and MAIL_FROM to the site&apos;s settings, then restart the site.
        </p>
      )}
      {emails.length === 0 ? (
        <div className="rounded-2xl border border-dashed p-8 text-center">
          <p className="font-bold text-brand">No emails sent yet</p>
          <p className="mt-1 text-muted-foreground">Emails you send from here are listed with who got them.</p>
          <Link href="/v1/admin/emails/new" className={`${primaryButtonClass} mx-auto mt-5 w-fit`}>
            <Plus className="size-5" aria-hidden="true" />
            Write one
          </Link>
        </div>
      ) : (
        <>
          <div className="relative overflow-x-auto rounded-2xl border bg-card">
            <table className="w-full min-w-[52rem] text-left">
              <caption className="sr-only">
                Emails {first} to {first + emails.length - 1} of {total}, newest first
              </caption>
              <thead className="border-b text-xs tracking-wider text-muted-foreground uppercase">
                <tr>
                  <th scope="col" className="px-4 py-3 font-bold">Subject</th>
                  <th scope="col" className="px-4 py-3 font-bold">To</th>
                  <th scope="col" className="px-4 py-3 font-bold">Result</th>
                  <th scope="col" className="px-4 py-3 font-bold">Status</th>
                  <th scope="col" className="px-4 py-3 font-bold">Sent</th>
                </tr>
              </thead>
              <tbody className="divide-y text-sm">
                {emails.map((email) => (
                  <tr key={email.id}>
                    <td className="px-4 py-3">
                      <Link href={`/v1/admin/emails/${email.id}`} className="block max-w-sm truncate text-base font-bold text-brand hover:underline">
                        {email.subject}
                      </Link>
                      <span className="block max-w-sm truncate text-muted-foreground">by {email.sentBy}</span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">{audienceLabel(email)}</td>
                    <td className="px-4 py-3">{resultLabel(email)}</td>
                    <td className="px-4 py-3">
                      <EmailStatusBadge status={email.status} />
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">{formatDateTime(email.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <nav aria-label="Pages" className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
            <p className="text-muted-foreground">
              Showing {first}–{first + emails.length - 1} of {total}
            </p>
            {pageCount > 1 && (
              <div className="flex gap-2">
                {page > 1 && (
                  <Link href={pageHref(page - 1)} className={`${secondaryButtonClass} h-10 px-3 text-sm`}>
                    <ChevronLeft className="size-4" aria-hidden="true" />
                    Previous
                  </Link>
                )}
                {page < pageCount && (
                  <Link href={pageHref(page + 1)} className={`${secondaryButtonClass} h-10 px-3 text-sm`}>
                    Next
                    <ChevronRight className="size-4" aria-hidden="true" />
                  </Link>
                )}
              </div>
            )}
          </nav>
        </>
      )}
    </>
  );
}

export default function AdminEmailsPage({ searchParams }: PageProps<"/v1/admin/emails">) {
  return (
    <>
      <PageHeading
        title="Emails"
        description="Emails sent to customers from here, newest first, in the shop's email design."
        action={
          <Link href="/v1/admin/emails/new" className={primaryButtonClass}>
            <Plus className="size-5" aria-hidden="true" />
            New email
          </Link>
        }
      />
      <div className="mt-8">
        <Suspense
          fallback={
            <Loading label="Loading emails…">
              <Skeleton className="h-96 rounded-2xl" />
            </Loading>
          }
        >
          <EmailList searchParams={searchParams} />
        </Suspense>
      </div>
    </>
  );
}
