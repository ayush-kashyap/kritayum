import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { POLICY_PAGES } from "./policy-links";
import { PolicyPage } from "./policy-ui";

export const metadata: Metadata = {
  title: "Policies | Kritayum",
  description: "Kritayum's shipping, cancellation, returns and refund policies, terms of use, privacy policy and contact details.",
  alternates: { canonical: "/policies" },
};

export default function PoliciesPage() {
  return (
    <PolicyPage title="Our policies" summary="How shipping, cancelling, returns and refunds work, the terms of shopping with us, and how we look after your data.">
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {POLICY_PAGES.map(({ href, title, description, icon: Icon }) => (
          <li key={href}>
            <Link
              href={href}
              className="group flex h-full flex-col rounded-2xl border bg-card p-6 hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-safe:transition-colors"
            >
              <span className="flex size-11 items-center justify-center rounded-full bg-primary/10 text-brand">
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <span className="mt-4 text-lg font-bold text-brand">{title}</span>
              <span className="mt-1 flex-1 leading-relaxed text-muted-foreground">{description}</span>
              <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-brand" aria-hidden="true">
                Read it
                <ArrowRight className="size-4 motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </PolicyPage>
  );
}
