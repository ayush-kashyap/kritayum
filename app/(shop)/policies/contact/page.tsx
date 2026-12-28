import type { Metadata } from "next";
import Link from "next/link";
import { Building2, Mail, MessageSquareWarning, Package, Phone, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { getPolicyFacts } from "@/app/lib/shop-settings";
import { ORDERS_EMAIL, SUPPORT_EMAIL } from "@/app/lib/site";
import { phoneHref } from "@/app/lib/store-details";
import { EmailLink, PolicyPage, PolicySection, policyLinkClass } from "../policy-ui";

export const metadata: Metadata = {
  title: "Contact us | Kritayum",
  description: "How to reach Kritayum about an order, a delivery, a return, a complaint or anything else.",
  alternates: { canonical: "/policies/contact" },
};

function ContactCard({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl border bg-card p-5 sm:p-6">
      <div className="flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-brand">
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <h3 className="font-bold">{title}</h3>
      </div>
      <div className="mt-3 space-y-1 leading-relaxed text-foreground/85">{children}</div>
    </div>
  );
}

export default async function ContactPage() {
  const facts = await getPolicyFacts();
  const business = facts.legalName || facts.address || facts.gstin;

  return (
    <PolicyPage
      eyebrow="Contact"
      title="Contact us"
      summary="Email support about anything: an order, a delivery, a return, or a question before you buy. Bulk and large orders have their own address."
      contact={false}
    >
      <PolicySection id="reach" title="Get in touch">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <ContactCard icon={Mail} title="Help with orders, and everything else">
            <p>
              <EmailLink email={SUPPORT_EMAIL} />
            </p>
            <p className="text-sm text-muted-foreground">
              Orders, deliveries, returns, your account, custom prints, or a question before you buy. For an order, please include
              its number, like KYM48302917.
            </p>
          </ContactCard>
          <ContactCard icon={Package} title="Bulk and large orders">
            <p>
              <EmailLink email={ORDERS_EMAIL} />
            </p>
            <p className="text-sm text-muted-foreground">Only for bulk or large orders and questions about them.</p>
          </ContactCard>
          {facts.phone && (
            <ContactCard icon={Phone} title="Customer care">
              <p>
                <a href={phoneHref(facts.phone)} className={policyLinkClass}>
                  {facts.phone}
                </a>
              </p>
            </ContactCard>
          )}
          <ContactCard icon={MessageSquareWarning} title="Complaints">
            {facts.grievanceOfficer && (
              <p>
                Grievance officer: <b>{facts.grievanceOfficer}</b>
                {facts.grievanceDesignation && <>, {facts.grievanceDesignation}</>}
              </p>
            )}
            <p>
              <EmailLink email={facts.grievanceEmail || SUPPORT_EMAIL} />
            </p>
            <p className="text-sm text-muted-foreground">We acknowledge complaints within 48 hours and aim to resolve them within a month.</p>
          </ContactCard>
        </div>
        <p>
          Many answers are already in the{" "}
          <Link href="/help" className={policyLinkClass}>
            Help center
          </Link>
          .
        </p>
      </PolicySection>

      {business && (
        <PolicySection id="business" title="Business details">
          <ContactCard icon={Building2} title={facts.legalName || "Kritayum"}>
            {facts.address && <p className="whitespace-pre-line">{facts.address}</p>}
            {facts.gstin && (
              <p>
                GSTIN: <span className="font-mono">{facts.gstin}</span>
              </p>
            )}
          </ContactCard>
        </PolicySection>
      )}
    </PolicyPage>
  );
}
