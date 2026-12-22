import { AdminModeProvider } from "@/app/components/admin-edit";
import SiteFooter from "@/app/components/site-footer";
import SiteHeader from "@/app/components/site-header";

// Shop pages share the site header and footer. The sign-in page and the admin panel sit outside this
// group, so they have neither. The page grows to fill the screen, so the footer stays at the bottom
// of short pages. Admins get Edit buttons throughout (see admin-edit.tsx).
export default function ShopLayout({ children }: LayoutProps<"/">) {
  return (
    <AdminModeProvider>
      <div className="flex flex-1 flex-col bg-background font-serif">
        <SiteHeader />
        <div className="flex-1">{children}</div>
        <SiteFooter />
      </div>
    </AdminModeProvider>
  );
}
