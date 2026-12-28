import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { User } from "lucide-react";
import logo from "@/app/assets/logo.png";
import logoCream from "@/app/assets/logo_cream.png";
import { getStaffAccess } from "@/app/lib/admin";
import { canUse, roleText } from "@/app/lib/staff-roles";
import { getCartCount } from "@/app/lib/cart";
import { getCategoryTree } from "@/app/lib/categories";
import { menuTopItems } from "@/app/lib/category-tree";
import { isDatabaseUnavailable } from "@/app/lib/db";
import { getCurrentUser, hasSessionCookie } from "@/app/lib/session";
import AccountMenu, { type HeaderAccount } from "./account-menu";
import { AdminModeSwitch } from "./admin-edit";
import CartLink from "./cart-link";
import { DeliveryLocation, DeliveryLocationSkeleton } from "./delivery-location";
import MegaMenu from "./mega-menu";
import MobileMenu, { MenuButton } from "./mobile-menu";
import SearchBar, { SearchForm } from "./search-bar";
import ThemeToggle from "./theme-toggle";

// Header icons get a 40px tap area, so they're easy to hit on a phone
const iconClass = "flex p-2";

const NO_EDITING = { products: false, menu: false };

// Who is signed in, for the account menu, and what their role lets them edit from the shop: products
// and the menu, each on its own (for the Edit buttons). isAdmin: on the team, so the menu links to the panel, which also shows their role. A
// super admin viewing the panel as another role gets that role's buttons. Visitors without a session
// cookie cost no database lookup.
async function headerAccount(): Promise<{ account: HeaderAccount; edit: { products: boolean; menu: boolean } }> {
  try {
    const user = await getCurrentUser();
    if (!user) return { account: null, edit: NO_EDITING };
    const { role, realRole } = await getStaffAccess();
    return {
      account: { name: user.name, email: user.email, isAdmin: role !== null, role: role && realRole ? roleText(role, realRole) : null },
      edit: { products: canUse(role, "products"), menu: canUse(role, "menu") },
    };
  } catch (error) {
    if (!isDatabaseUnavailable(error)) throw error;
    // The session can't be checked right now: a session cookie still means they're most likely signed in
    return { account: (await hasSessionCookie()) ? { name: null, email: null, isAdmin: false } : null, edit: NO_EDITING };
  }
}

// Filled in per request, while the rest of the header stays prebuilt. Someone whose role includes
// products or the menu also gets their Edit buttons around the shop.
async function HeaderAccountMenu() {
  const { account, edit } = await headerAccount();
  return (
    <>
      <AccountMenu account={account} />
      <AdminModeSwitch products={edit.products} menu={edit.menu} />
    </>
  );
}

// How many items are in the cart, filled in per request. Guests with no cart cost no database lookup.
async function cartCount() {
  try {
    return await getCartCount();
  } catch (error) {
    if (!isDatabaseUnavailable(error)) throw error;
    // The plain bag, while the database can't be reached
    return 0;
  }
}
async function HeaderCartLink() {
  return <CartLink count={await cartCount()} />;
}

// The menu, from the shop's categories. Both read one cached copy, built into the page. Top items
// that can't hold products are left out (see menuTopItems).
async function HeaderMobileMenu() {
  return <MobileMenu categories={menuTopItems(await getCategoryTree())} />;
}
async function HeaderMegaMenu() {
  return <MegaMenu categories={menuTopItems(await getCategoryTree())} />;
}

// The box shows straight away; on the search page, what was searched for fills in a moment later
function HeaderSearch({ className = "" }: { className?: string }) {
  return (
    <Suspense fallback={<SearchForm className={className} />}>
      <SearchBar className={className} />
    </Suspense>
  );
}

// It stays at the top of the screen while the page scrolls. Its height per screen size is in
// globals.css (--header-height): keep them in step.
export default function SiteHeader() {
  return (
    <header id="site-header" className="sticky top-0 z-40 bg-background">
      {/* The phone menu opens just under this row */}
      <div className="relative flex h-16 w-full items-center gap-4 px-4 lg:h-20">
        {/* The two sides share what the search box leaves equally, so it's in the middle where there's room */}
        <div className="flex flex-1 basis-0 items-center gap-1">
          <Suspense
            fallback={
              <div className="lg:hidden">
                <MenuButton />
              </div>
            }
          >
            <HeaderMobileMenu />
          </Suspense>
          <Link href="/" className="shrink-0">
            {/* At the top of every page, so loaded at once rather than lazily: both are small, and the
                theme picks which shows. height is its largest (lg:h-15), so the files sent are no
                bigger than that needs. Without a max-width the logo counts at its full width, so the
                search box gives way rather than sliding under it. Exactly centred, the tall K makes the
                wordmark look high, so it sits 5% lower (2–3px). */}
            <Image className="h-10 w-auto max-w-none translate-y-[5%] lg:h-15 dark:hidden" src={logo} height={60} loading="eager" alt="Kritayum" />
            <Image
              className="hidden h-10 w-auto max-w-none translate-y-[5%] lg:h-15 dark:block"
              src={logoCream}
              height={60}
              loading="eager"
              alt="Kritayum"
            />
          </Link>
        </div>

        <HeaderSearch className="hidden w-full max-w-2xl md:block" />

        <div className="flex flex-1 basis-0 items-center justify-end gap-2">
          {/* Where orders go, beside the icons from tablet width. Its room is fixed, so the search box
              doesn't move with the address and never covers it. Phones have it in a strip instead. */}
          <div className="hidden w-48 shrink-0 justify-end md:flex">
            <Suspense fallback={<DeliveryLocationSkeleton variant="top-row" />}>
              <DeliveryLocation variant="top-row" />
            </Suspense>
          </div>
          {/* Pulled into the edge space by the icons' padding, so the last icon lines up with the page */}
          <div className="-mr-2 flex items-center lg:gap-2">
            {/* The plain bag shows for the moment before the count arrives */}
            <Suspense fallback={<CartLink />}>
              <HeaderCartLink />
            </Suspense>
            {/* The plain icon shows for the moment before the menu arrives */}
            <Suspense fallback={<User className="box-content p-2" aria-hidden="true" />}>
              <HeaderAccountMenu />
            </Suspense>
            {/* On phones the theme switch is in the menu instead */}
            <span className={`${iconClass} hidden lg:flex`}>
              <ThemeToggle />
            </span>
          </div>
        </div>
      </div>

      {/* Phones: the search box gets a row of its own */}
      <div className="px-4 pb-3 md:hidden">
        <HeaderSearch />
      </div>
      <div className="md:hidden">
        <Suspense fallback={<DeliveryLocationSkeleton variant="strip" />}>
          <DeliveryLocation variant="strip" />
        </Suspense>
      </div>

      {/* The menu, in a strip of its own on wide screens. Smaller screens have it behind the menu button. */}
      <Suspense fallback={<div className="hidden h-12 bg-nav lg:block" />}>
        <HeaderMegaMenu />
      </Suspense>
    </header>
  );
}
