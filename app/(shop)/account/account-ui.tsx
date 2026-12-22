import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import RetryButton from "./retry-button";

export function PageHeading({ title, description, action }: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        <h1 className="text-3xl font-bold text-brand sm:text-4xl">{title}</h1>
        {description && <p className="mt-2 max-w-prose text-muted-foreground">{description}</p>}
      </div>
      {action}
    </div>
  );
}

// A card for one part of a page. "danger" outlines it in red, for actions that can't be undone.
export function Section({ title, description, icon: Icon, tone = "default", headingId, children }: {
  title: string;
  description?: ReactNode;
  icon?: LucideIcon;
  tone?: "default" | "danger";
  headingId?: string;
  children: ReactNode;
}) {
  const danger = tone === "danger";
  return (
    <section
      aria-labelledby={headingId}
      className={`rounded-2xl border bg-card p-5 sm:p-7 ${danger ? "border-destructive/50" : ""}`}
    >
      <div className="flex items-start gap-4">
        {Icon && (
          <span
            className={`hidden size-11 shrink-0 items-center justify-center rounded-full sm:flex ${
              danger ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-brand"
            }`}
          >
            <Icon className="size-5" aria-hidden="true" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h2 id={headingId} className={`text-xl font-bold ${danger ? "text-destructive" : "text-brand"}`}>
            {title}
          </h2>
          {description && <p className="mt-1 text-muted-foreground">{description}</p>}
          <div className="mt-5">{children}</div>
        </div>
      </div>
    </section>
  );
}

// Shown in place of a page's content while the database can't be reached. The title is for
// pages whose heading comes from the data, like the overview's greeting.
export function AccountUnavailable({ title }: { title?: string }) {
  return (
    <>
      {title && <PageHeading title={title} />}
      <div
        role="alert"
        className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-destructive/40 bg-destructive/5 p-5 ${title ? "mt-8" : ""}`}
      >
        <p className="text-destructive">We can&apos;t load your account right now. Please try again in a moment.</p>
        <RetryButton />
      </div>
    </>
  );
}

// A grey bar that pulses while the real content loads
export function Skeleton({ className = "" }: { className?: string }) {
  // Rounded corners unless the caller picks its own shape, such as rounded-full for a circle
  const shape = /\brounded-/.test(className) ? "" : "rounded-lg";
  return <span aria-hidden="true" className={`block bg-primary/10 motion-safe:animate-pulse ${shape} ${className}`} />;
}

// Wraps a loading placeholder, so screen readers hear one "Loading…" instead of empty shapes
export function Loading({ label, className = "", children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div role="status" aria-live="polite" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

// A card shaped like a form section, for pages whose sections are still loading
export function SectionSkeleton({ rows = 2 }: { rows?: number }) {
  return (
    <div className="rounded-2xl border bg-card p-5 sm:p-7">
      <div className="flex items-start gap-4">
        <Skeleton className="hidden size-11 shrink-0 rounded-full sm:block" />
        <div className="min-w-0 flex-1">
          <Skeleton className="h-6 w-44" />
          <Skeleton className="mt-2 h-4 w-full max-w-sm" />
          <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2">
            {Array.from({ length: rows }, (_, index) => (
              <div key={index}>
                <Skeleton className="h-4 w-24" />
                <Skeleton className="mt-2 h-12 w-full rounded-xl" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// "+919876543210" as "+91 98765 43210"
export function formatPhone(phone: string) {
  const match = phone.match(/^\+91(\d{5})(\d{5})$/);
  return match ? `+91 ${match[1]} ${match[2]}` : phone;
}
