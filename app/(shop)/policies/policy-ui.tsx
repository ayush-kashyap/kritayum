import Link from "next/link";
import { Mail, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { CONTACTS } from "@/app/lib/site";
import { POLICIES_UPDATED } from "./policy-links";

// Pieces the policy pages share, so they read and look alike

export const policyLinkClass = "font-bold text-brand underline underline-offset-4 hover:opacity-80";

// The page: its heading, an optional "at a glance" row, the sections, and who to ask
export function PolicyPage({ eyebrow = "Policies", title, summary, glance, sections, contact = true, children }: {
  eyebrow?: string;
  // The "Questions about this?" box at the end; the contact page has its own
  contact?: boolean;
  title: string;
  summary: ReactNode;
  glance?: { icon: LucideIcon; title: string; text: ReactNode }[];
  // For "On this page"; left out on short pages
  sections?: { id: string; title: string }[];
  children: ReactNode;
}) {
  return (
    <main className="min-w-0">
      <header className="border-b pb-8">
        <p className="text-sm font-bold tracking-[0.2em] text-muted-foreground uppercase">{eyebrow}</p>
        <h1 className="mt-2 text-3xl font-bold text-balance text-brand sm:text-4xl">{title}</h1>
        <p className="mt-3 max-w-2xl text-lg leading-relaxed text-pretty text-foreground/80">{summary}</p>
        <p className="mt-4 text-sm text-muted-foreground">Last updated {POLICIES_UPDATED}</p>
      </header>

      {glance && (
        <ul aria-label="At a glance" className={`mt-8 grid grid-cols-1 gap-3 ${glance.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2 xl:grid-cols-4"}`}>
          {glance.map(({ icon: Icon, title: glanceTitle, text }) => (
            <li key={glanceTitle} className="rounded-2xl border bg-card p-5">
              <span className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-brand">
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <p className="mt-3 font-bold">{glanceTitle}</p>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{text}</p>
            </li>
          ))}
        </ul>
      )}

      {sections && sections.length > 0 && (
        <nav aria-labelledby="on-this-page" className="mt-8 rounded-2xl border border-dashed border-primary/40 p-5">
          <h2 id="on-this-page" className="text-sm font-bold tracking-wider text-muted-foreground uppercase">
            On this page
          </h2>
          <ol className="mt-3 grid grid-cols-1 gap-x-8 gap-y-1.5 text-sm sm:grid-cols-2">
            {sections.map((section, index) => (
              <li key={section.id} className="flex gap-2">
                <span className="w-5 shrink-0 text-right font-mono text-muted-foreground tabular-nums">{index + 1}.</span>
                <a href={`#${section.id}`} className="font-bold text-brand underline-offset-4 hover:underline">
                  {section.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>
      )}

      <div className="mt-10 space-y-12">{children}</div>

      {contact && <PolicyContact />}
    </main>
  );
}

// One part of a policy, with a heading that can be linked to
export function PolicySection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="text-2xl font-bold text-brand">
        {title}
      </h2>
      <div className="mt-4 max-w-3xl space-y-4 leading-relaxed text-foreground/85">{children}</div>
    </section>
  );
}

export function PolicyList({ children }: { children: ReactNode }) {
  return <ul className="list-disc space-y-2 pl-5 marker:text-brand">{children}</ul>;
}

// A highlighted note inside a section
export function PolicyNote({ children }: { children: ReactNode }) {
  return <div className="rounded-xl border-l-4 border-primary bg-primary/5 px-4 py-3 text-foreground/90">{children}</div>;
}

export function EmailLink({ email }: { email: string }) {
  return (
    <a href={`mailto:${email}`} className={`${policyLinkClass} wrap-break-word`}>
      {email}
    </a>
  );
}

// At the end of every policy page
function PolicyContact() {
  return (
    <section aria-labelledby="policy-contact" className="mt-14 rounded-2xl bg-primary p-6 text-primary-foreground sm:p-8">
      <div className="flex items-center gap-4">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary-foreground/15">
          <Mail className="size-6" aria-hidden="true" />
        </span>
        <div>
          <h2 id="policy-contact" className="text-xl font-bold">
            Questions about this?
          </h2>
          <p className="mt-1 opacity-90">
            Email us, or see{" "}
            <Link href="/policies/contact" className="font-bold underline underline-offset-4 hover:opacity-80">
              all the ways to reach us
            </Link>
            .
          </p>
        </div>
      </div>
      <dl className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {CONTACTS.map((contact) => (
          <div key={contact.email} className="rounded-xl bg-primary-foreground/10 px-4 py-3">
            <dt className="text-sm opacity-90">{contact.label}</dt>
            <dd className="mt-0.5">
              <a href={`mailto:${contact.email}`} className="font-bold wrap-break-word underline underline-offset-4 hover:opacity-80">
                {contact.email}
              </a>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
