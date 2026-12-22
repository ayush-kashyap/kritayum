import type { SentEmailSummary } from "@/app/lib/admin-emails";

// Pieces shared by the email pages

const BADGES: Record<SentEmailSummary["status"], { label: string; className: string }> = {
  sent: { label: "Sent", className: "bg-primary/10 text-brand" },
  partial: { label: "Partly sent", className: "border border-destructive/50 text-destructive" },
  failed: { label: "Not sent", className: "bg-destructive/10 text-destructive" },
  sending: { label: "Sending…", className: "border border-dashed border-muted-foreground/60 text-muted-foreground" },
  stalled: { label: "Stopped part way", className: "border border-destructive/50 text-destructive" },
};

export function EmailStatusBadge({ status }: { status: SentEmailSummary["status"] }) {
  const { label, className } = BADGES[status];
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap ${className}`}>{label}</span>;
}

// "All customers", "3 people", or the one address
export function audienceLabel(email: Pick<SentEmailSummary, "audience" | "total">, firstAddress?: string) {
  if (email.audience === "customers") return "All customers";
  if (email.total === 1 && firstAddress) return firstAddress;
  return `${email.total} ${email.total === 1 ? "person" : "people"}`;
}

// "10 sent · 1 failed · 2 unsubscribed"
export function resultLabel(email: Pick<SentEmailSummary, "sent" | "failed" | "skipped" | "pending">) {
  return [
    `${email.sent} sent`,
    email.failed > 0 && `${email.failed} failed`,
    email.pending > 0 && `${email.pending} waiting`,
    email.skipped > 0 && `${email.skipped} unsubscribed`,
  ]
    .filter(Boolean)
    .join(" · ");
}
