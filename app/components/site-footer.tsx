import Image from "next/image";
import Link from "next/link";
import { cacheLife } from "next/cache";
import { Suspense } from "react";
import { Banknote, Truck } from "lucide-react";
import logo from "@/app/assets/logo.png";
import logoCream from "@/app/assets/logo_cream.png";
import { POLICY_PAGES } from "@/app/(shop)/policies/policy-links";
import { adminMenuPath } from "@/app/lib/admin-links";
import { getCategoryTree } from "@/app/lib/categories";
import { menuTopItems } from "@/app/lib/category-tree";
import { CONTACTS } from "@/app/lib/site";
import { AdminEditLink } from "./admin-edit";
import LeavingSiteLink from "./leaving-site-link";

const headingClass = "text-sm font-bold tracking-[0.15em] text-brand uppercase";
const linkClass = "text-foreground/80 underline-offset-4 hover:text-brand hover:underline";

const HELP_LINKS = [
  { href: "/help", label: "Help center" },
  { href: "/account", label: "Your account" },
  { href: "/cart", label: "Your bag" },
  { href: "/account/addresses", label: "Saved addresses" },
  { href: "/account/privacy", label: "Privacy center" },
];

// The year for the copyright line: worked out when the page is built, and again each day
async function currentYear() {
  "use cache";
  cacheLife("days");
  return new Date().getFullYear();
}

// The menu's top items, from the same cached copy as the header's menu, as the menu shows them
async function ShopLinks() {
  const categories = menuTopItems(await getCategoryTree());
  return categories.map((category) => (
    <li key={category.path}>
      <Link href={category.path} className={linkClass}>
        {category.name}
      </Link>
    </li>
  ));
}

// At the bottom of every shop page
export default async function SiteFooter() {
  return (
    <footer className="border-t bg-card text-card-foreground">
      <div className="mx-auto grid max-w-7xl grid-cols-2 gap-x-6 gap-y-10 px-4 pt-12 pb-10 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.3fr)] lg:gap-x-10">
        <div className="col-span-2 lg:col-span-1">
          <Link href="/" className="inline-block">
            {/* Lazy, so only the one the theme shows is downloaded */}
            <Image className="h-12 w-auto dark:hidden" src={logo} height={48} alt="Kritayum home" />
            <Image className="hidden h-12 w-auto dark:block" src={logoCream} height={48} alt="Kritayum home" />
          </Link>
          <p className="mt-3 max-w-sm leading-relaxed text-foreground/80">
            Clothing for every day, and T-shirts and apparel printed on demand with your own design.
          </p>
          {/* Keep in step with the cart's rules and the product page's cards */}
          <ul className="mt-5 space-y-2 text-sm">
            <li className="flex items-center gap-2.5">
              <Truck className="size-4 shrink-0 text-brand" aria-hidden="true" />
              One shipping fee per product, however many you buy
            </li>
            <li className="flex items-center gap-2.5">
              <Banknote className="size-4 shrink-0 text-brand" aria-hidden="true" />
              Cash on delivery across India
            </li>
          </ul>
        </div>

        <nav aria-labelledby="footer-shop">
          <div className="flex items-center gap-3">
            <h2 id="footer-shop" className={headingClass}>
              Shop
            </h2>
            <AdminEditLink href={adminMenuPath()} label="Edit the menu" />
          </div>
          <ul className="mt-4 space-y-2.5">
            <Suspense>
              <ShopLinks />
            </Suspense>
          </ul>
        </nav>

        <nav aria-labelledby="footer-help">
          <h2 id="footer-help" className={headingClass}>
            Help
          </h2>
          <ul className="mt-4 space-y-2.5">
            {HELP_LINKS.map(({ href, label }) => (
              <li key={href}>
                <Link href={href} className={linkClass}>
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <section aria-labelledby="footer-contact" className="col-span-2 lg:col-span-1">
          <h2 id="footer-contact" className={headingClass}>
            Contact us
          </h2>
          <dl className="mt-4 space-y-3">
            {CONTACTS.map(({ label, email }) => (
              <div key={email}>
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd>
                  <a href={`mailto:${email}`} className={`${linkClass} font-bold wrap-break-word`}>
                    {email}
                  </a>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </div>

      <div className="border-t">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-5 text-sm text-muted-foreground lg:flex-row lg:items-center lg:justify-between lg:gap-6">
          <p>© {await currentYear()} Kritayum. All rights reserved.</p>
          <nav aria-label="Policies">
            <ul className="flex flex-wrap gap-x-5 gap-y-2">
              {POLICY_PAGES.map(({ href, short }) => (
                <li key={href}>
                  <Link href={href} className="underline-offset-4 hover:text-brand hover:underline">
                    {short}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          {/* The site's credit, beside the copyright line where site credits usually go */}
          <p>
            Crafted by{" "}
            <LeavingSiteLink
              href="https://ayushk.in"
              about="the portfolio of Ayush Kashyap, who crafted this site"
              className="font-bold text-foreground/80 underline underline-offset-4 hover:text-brand"
            >
              Ayush Kashyap
            </LeavingSiteLink>
          </p>
        </div>
      </div>
    </footer>
  );
}
