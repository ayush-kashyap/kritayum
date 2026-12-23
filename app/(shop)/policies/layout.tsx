import { Suspense } from "react";
import PolicyNav, { PolicyNavLinks } from "./policy-nav";

// The policy pages: their menu beside the page on wide screens (staying in view, and scrolling by
// itself on a short screen so no link is out of reach), above it on phones
export default function PoliciesLayout({ children }: LayoutProps<"/policies">) {
  return (
    <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-x-12 gap-y-6 px-5 pt-6 pb-16 sm:px-8 lg:grid-cols-[14rem_minmax(0,1fr)] lg:pt-10">
      <aside className="lg:sticky lg:top-below-header lg:max-h-[calc(100dvh-var(--header-height,0px)-3rem)] lg:self-start lg:overflow-y-auto lg:overscroll-contain">
        <Suspense fallback={<PolicyNavLinks pathname={null} />}>
          <PolicyNav />
        </Suspense>
      </aside>
      {children}
    </div>
  );
}
