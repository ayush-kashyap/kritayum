import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

// A whole-page message, like a page that isn't there or one that failed: the icon (for a code like
// 404, drawn as its middle digit), the title, a few words and what to do next. In a <main> of its
// own, unless the page around it has one (as the admin panel does).
export default function StatusPage({ code, icon: Icon, title, children, actions, as: Tag = "main" }: {
  // Three characters, like "404"; none for errors, which have no code customers would know
  code?: string;
  icon: LucideIcon;
  title: string;
  children: ReactNode;
  actions?: ReactNode;
  as?: "main" | "div";
}) {
  return (
    <Tag className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center px-4 py-14 text-center sm:py-20">
      {code ? (
        <div aria-hidden="true" className="flex items-center gap-2 text-[6.5rem] leading-none font-bold text-primary/20 select-none sm:gap-3 sm:text-[9rem]">
          <span>{code.slice(0, 1)}</span>
          <span className="flex size-22 items-center justify-center rounded-full bg-primary/10 text-brand sm:size-30">
            <Icon className="size-10 sm:size-13" />
          </span>
          <span>{code.slice(2)}</span>
        </div>
      ) : (
        <span className="flex size-20 items-center justify-center rounded-full bg-primary/10 text-brand">
          <Icon className="size-9" aria-hidden="true" />
        </span>
      )}
      <h1 className="mt-6 text-3xl font-bold text-balance text-brand sm:text-4xl">{title}</h1>
      <div className="mt-3 max-w-md space-y-2 text-pretty text-muted-foreground">{children}</div>
      {actions && <div className="mt-8 flex w-full flex-col justify-center gap-3 sm:w-auto sm:flex-row">{actions}</div>}
    </Tag>
  );
}
