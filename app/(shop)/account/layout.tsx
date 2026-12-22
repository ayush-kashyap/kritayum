import { Suspense } from "react";
import AccountNav, { AccountNavLinks } from "./account-nav";

// Every account page: the side menu on large screens, and the page itself. The menu marks the page
// it's on, which it finds from the address: for an order's page that's known only on each visit, so
// the menu shows unmarked until then.
export default function AccountLayout({ children }: LayoutProps<"/account">) {
  return (
    <main className="mx-auto w-full max-w-6xl px-5 pt-6 pb-16 sm:px-8 lg:pt-10">
      <div className="lg:grid lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-12 xl:gap-16">
        <Suspense fallback={<AccountNavLinks pathname={null} />}>
          <AccountNav />
        </Suspense>
        <div className="min-w-0">{children}</div>
      </div>
    </main>
  );
}
