import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import banner1 from "@/app/assets/banner1.png";
import banner2 from "@/app/assets/banner2.png";
import banner3 from "@/app/assets/banner3.png";
import { AdminEditLink } from "@/app/components/admin-edit";
import BannerCarousel, { type Banner } from "@/app/components/banner-carousel";
import JsonLd from "@/app/components/json-ld";
import ProductCard from "@/app/components/product-card";
import { adminMenuPath } from "@/app/lib/admin-links";
import { getCategoryTree } from "@/app/lib/categories";
import type { ProductCardView } from "@/app/lib/product-view";
import { getHomeProducts } from "@/app/lib/products";
import { homeJsonLd } from "@/app/lib/seo";
import { Loading, Skeleton } from "./account/account-ui";

// The home page. The offers are pictures in app/assets; the categories and products come from
// the database, so what's added there shows here by itself (see app/lib/products.ts).

export const metadata: Metadata = {
  title: "Kritayum | Clothing and custom prints online in India",
  description:
    "Shop clothing online in India at Kritayum, and T-shirts and apparel printed on demand with your own design. Cash on delivery across India.",
  alternates: { canonical: "/" },
};

const BANNERS: Banner[] = [
  { image: banner1, alt: "Free delivery on your first order. No minimum order required." },
  { image: banner2, alt: "Cash on delivery, available across India." },
  {
    image: banner3,
    alt: "Customised T-shirts available. Get 50% off your first customised T-shirt with code KRITAYUMNEW.",
  },
];

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-7xl px-4 pt-4 pb-16 sm:pt-6">
      {/* The shop and its search, for search engines */}
      <JsonLd data={homeJsonLd()} />
      <h1 className="sr-only">Kritayum</h1>
      <BannerCarousel banners={BANNERS} label="Offers" />

      <Suspense>
        <CategoryTiles />
      </Suspense>
      <Suspense fallback={<ProductsSkeleton />}>
        <ProductSections />
      </Suspense>
    </main>
  );
}

function Section({ id, title, subtitle, action, children }: {
  id: string;
  title: string;
  subtitle?: string;
  // Beside the heading, like the Edit button admins see
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="mt-12 sm:mt-16">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 id={id} className="text-2xl font-semibold text-brand sm:text-3xl">
          {title}
        </h2>
        {action}
      </div>
      {subtitle && <p className="mt-1 text-muted-foreground">{subtitle}</p>}
      <div className="mt-6">{children}</div>
    </section>
  );
}

// The menu's top items that have categories under them, such as Women and Men
async function CategoryTiles() {
  const departments = (await getCategoryTree()).filter((item) => item.children.length > 0);
  if (departments.length === 0) return null;

  return (
    <Section
      id="shop-by-category"
      title="Shop by category"
      action={<AdminEditLink href={adminMenuPath()} label="Edit the menu's categories">Edit menu</AdminEditLink>}
    >
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(13rem,1fr))] sm:gap-4">
        {departments.map((department) => (
          <li key={department.path}>
            <Link
              href={department.path}
              className="group isolate flex h-full min-h-44 flex-col overflow-hidden rounded-2xl border border-border bg-card p-4 hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:p-6"
            >
              <span className="text-xl font-semibold text-brand sm:text-2xl">{department.name}</span>
              <span className="mt-1.5 text-sm text-muted-foreground">
                {department.children
                  .slice(0, 3)
                  .map((group) => group.name)
                  .join(", ")}
              </span>
              <span className="relative mt-auto flex items-center gap-1 pt-5 text-sm font-bold text-brand">
                {/* Its first letter, large and faint, as decoration. It hangs from this last row, so
                    however long the names above, it never sits under them. */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-3 -right-5 -z-10 text-[7rem] leading-none font-normal text-primary/10 select-none sm:-right-7 sm:text-[9rem]"
                >
                  {department.name.charAt(0)}
                </span>
                Shop now
                <ArrowRight
                  className="size-4 transition-transform group-hover:translate-x-1 motion-reduce:transition-none"
                  aria-hidden="true"
                />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}

async function ProductSections() {
  const products = await getHomeProducts();

  if (products.status === "database-down") {
    return (
      <Section id="new-arrivals" title="New arrivals">
        <p role="status" className="rounded-2xl border border-dashed border-border px-6 py-10 text-center text-muted-foreground">
          We can&apos;t show our products right now. Try again in a few minutes.
        </p>
      </Section>
    );
  }

  return (
    <>
      <Section id="new-arrivals" title="New arrivals" subtitle="The latest additions to Kritayum">
        {products.newArrivals.length > 0 ? (
          <ProductGrid products={products.newArrivals} />
        ) : (
          <p className="rounded-2xl border border-dashed border-border px-6 py-10 text-center text-muted-foreground">
            Nothing here yet. Check back soon.
          </p>
        )}
      </Section>
      {products.onSale.length > 0 && (
        <Section id="on-sale" title="On sale" subtitle="The biggest savings right now">
          <ProductGrid products={products.onSale} />
        </Section>
      )}
    </>
  );
}

const gridClass = "grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-5 md:grid-cols-3 lg:grid-cols-4";

function ProductGrid({ products }: { products: ProductCardView[] }) {
  return (
    <ul className={gridClass}>
      {products.map((product) => (
        <li key={product.id}>
          <ProductCard product={product} />
        </li>
      ))}
    </ul>
  );
}

function ProductsSkeleton() {
  return (
    <Loading label="Loading products…" className="mt-12 sm:mt-16">
      <Skeleton className="h-8 w-48" />
      <div className={`mt-6 ${gridClass}`}>
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index}>
            <Skeleton className="aspect-3/4 rounded-2xl" />
            <Skeleton className="mt-3 h-5 w-3/4" />
            <Skeleton className="mt-2 h-4 w-1/3" />
          </div>
        ))}
      </div>
    </Loading>
  );
}
