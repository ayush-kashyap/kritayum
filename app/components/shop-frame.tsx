import { Suspense, type ReactNode } from "react";
import { AdminModeProvider } from "@/app/components/admin-edit";
import PasswordGate from "@/app/components/password-gate";
import SiteFooter from "@/app/components/site-footer";
import SiteHeader from "@/app/components/site-header";

// The shop's header and footer around a page. The page grows to fill the screen, so the footer stays
// at the bottom of short pages. Admins get Edit buttons throughout (see admin-edit.tsx). Accounts
// without a password are sent to create one (password-gate.tsx). Used by the shop's layout and by
// the page shown for addresses that aren't there. Keyboard users can skip past the header's links
// with the first Tab.
export default function ShopFrame({ children }: { children: ReactNode }) {
  return (
    <AdminModeProvider>
      <div className="flex flex-1 flex-col bg-background font-serif">
        <a
          href="#main-content"
          className="sr-only rounded-xl bg-primary font-bold text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-60 focus:px-4 focus:py-2.5"
        >
          Skip to content
        </a>
        <Suspense fallback={null}>
          <PasswordGate />
        </Suspense>
        <SiteHeader />
        {/* Focusable, so after the skip link, Tab carries on from the page rather than the header */}
        <div id="main-content" tabIndex={-1} className="flex-1 outline-none">
          {children}
        </div>
        <SiteFooter />
      </div>
    </AdminModeProvider>
  );
}
