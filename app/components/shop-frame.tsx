import { Suspense, type ReactNode } from "react";
import { AdminModeProvider } from "@/app/components/admin-edit";
import PasswordGate from "@/app/components/password-gate";
import SiteFooter from "@/app/components/site-footer";
import SiteHeader from "@/app/components/site-header";

// The shop's header and footer around a page. The page grows to fill the screen, so the footer stays
// at the bottom of short pages. Admins get Edit buttons throughout (see admin-edit.tsx). Accounts
// without a password are sent to create one (password-gate.tsx). Used by the shop's layout and by
// the page shown for addresses that aren't there.
export default function ShopFrame({ children }: { children: ReactNode }) {
  return (
    <AdminModeProvider>
      <div className="flex flex-1 flex-col bg-background font-serif">
        <Suspense fallback={null}>
          <PasswordGate />
        </Suspense>
        <SiteHeader />
        <div className="flex-1">{children}</div>
        <SiteFooter />
      </div>
    </AdminModeProvider>
  );
}
