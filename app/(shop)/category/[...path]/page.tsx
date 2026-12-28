import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { AdminEditLink } from "@/app/components/admin-edit";
import JsonLd from "@/app/components/json-ld";
import ProductCard from "@/app/components/product-card";
import { adminMenuPath } from "@/app/lib/admin-links";
import { getCategoryTree } from "@/app/lib/categories";
import { allCategoryPaths, findCategory, shopListAt, type MenuCategory } from "@/app/lib/category-tree";
import { CATEGORY_MAX_PAGES, CATEGORY_PAGE_LIMIT, getCategoryProducts } from "@/app/lib/products";
import { breadcrumbJsonLd } from "@/app/lib/seo";
import { Loading, Skeleton } from "../../account/account-ui";

// A page for every category in the menu. Built at /category/women/western-wear/tops and shown at
// /women/western-wear/tops: the proxy sends a category's own address here, and any other address
// finds no page and gets a real 404.

// Built ahead of time for the categories there are at build time. One added later is built on
// its first visit.
export async function generateStaticParams() {
  return allCategoryPaths(await getCategoryTree()).map((path) => ({ path: path.slice(1).split("/") }));
}

type Params = PageProps<"/category/[...path]">["params"];
type SearchParams = PageProps<"/category/[...path]">["searchParams"];

async function categoryAt(params: Params) {
  const { path } = await params;
  return findCategory(await getCategoryTree(), `/${path.join("/")}`);
}

export async function generateMetadata({ params }: PageProps<"/category/[...path]">): Promise<Metadata> {
  const found = await categoryAt(params);
  if (!found) return {};
  const { category, trail } = found;
  const top = trail[0];
  return {
    // "Tops | Women | Kritayum", or "Women | Kritayum" for a top item
    title: category === top ? `${category.name} | Kritayum` : `${category.name} | ${top.name} | Kritayum`,
    description: category.description ?? `Shop ${category.name} online in India at Kritayum.`,
    // Every page of "Show more" counts as the category's own page
    alternates: { canonical: category.path },
  };
}

// "/women/western-wear" becomes "group-women-western-wear"
const groupId = (path: string) => `group${path.replaceAll("/", "-")}`;

const pillClass =
  "inline-flex rounded-full border border-primary/40 px-4 py-2 text-sm font-bold text-brand hover:bg-primary/5";

// Grid of 2 columns on phones, 3 on tablets and 4 on wider screens, as ProductCard expects
const gridClass = "grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-5 md:grid-cols-3 lg:grid-cols-4";

// The page's frame is the same for every category, so links to any of them share one prefetch and
// open at once. What depends on the address, from the breadcrumb down, streams in behind a
// placeholder shaped like it. An address that isn't a category never gets here (see above), so its
// 404 doesn't wait for this.
export default function CategoryPage({ params, searchParams }: PageProps<"/category/[...path]">) {
  return (
    <main className="mx-auto w-full max-w-7xl px-4 pt-4 pb-16 sm:pt-6">
      <Suspense fallback={<CategorySkeleton />}>
        <Category params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Category({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const found = await categoryAt(params);
  if (!found) notFound();
  const { category, trail } = found;
  const hasGroups = category.children.some((child) => child.children.length > 0);

  return (
    <>
      <JsonLd data={breadcrumbJsonLd(trail)} />
      <nav aria-label="Breadcrumb">
        <ol className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
          <li>
            <Link href="/" className="hover:text-brand hover:underline">
              Home
            </Link>
          </li>
          {trail.map((step) => (
            <li key={step.path} className="flex items-center gap-1">
              <ChevronRight className="size-3.5" aria-hidden="true" />
              {step === category ? (
                <span aria-current="page">{step.name}</span>
              ) : (
                <Link href={step.path} className="hover:text-brand hover:underline">
                  {step.name}
                </Link>
              )}
            </li>
          ))}
        </ol>
      </nav>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="text-3xl font-semibold text-foreground">{category.name}</h1>
        <AdminEditLink href={adminMenuPath(category.path)} label={`Edit ${category.name} in the menu`}>
          Edit category
        </AdminEditLink>
      </div>

      {/* A top item shows each group with its categories; a group shows its categories */}
      {hasGroups ? (
        <div className="mt-8 grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {category.children.map((group) => (
            <section key={group.path} aria-labelledby={groupId(group.path)}>
              <h2 id={groupId(group.path)} className="text-sm font-bold tracking-wide text-brand uppercase">
                <Link href={group.path} className="hover:underline">
                  {group.name}
                </Link>
              </h2>
              <ul className="mt-3 flex flex-wrap gap-2">
                {group.children.map((item) => (
                  <li key={item.path}>
                    <Link href={item.path} className={pillClass}>
                      {item.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        category.children.length > 0 && (
          <ul aria-label={`${category.name} categories`} className="mt-6 flex flex-wrap gap-2">
            {category.children.map((child) => (
              <li key={child.path}>
                <Link href={child.path} className={pillClass}>
                  {child.name}
                </Link>
              </li>
            ))}
          </ul>
        )
      )}

      {/* The products come from the database, so they can arrive after the rest */}
      <Suspense fallback={<ProductsSkeleton spaced={category.children.length > 0} />}>
        <CategoryProducts category={category} parent={trail.at(-2) ?? null} searchParams={searchParams} />
      </Suspense>
    </>
  );
}

// "1 product", "24 products"
const productCount = (count: number) => `${count} ${count === 1 ? "product" : "products"}`;

// The first page of products is built into the page. Later ones, asked for with ?page=, come per
// visit below it (see MoreProducts), so the first stays prebuilt.
async function CategoryProducts({
  category,
  parent,
  searchParams,
}: {
  category: MenuCategory;
  parent: MenuCategory | null;
  searchParams: SearchParams;
}) {
  const result = await getCategoryProducts(category.path, 1);
  const list = shopListAt(category.path);
  // Below its categories, the list gets a heading of its own; on its own, the page's heading names it
  const hasCategories = category.children.length > 0;

  return (
    <section aria-labelledby="category-products" className={hasCategories ? "mt-12" : "mt-6"}>
      <h2 id="category-products" className={hasCategories ? "text-2xl font-semibold text-brand" : "sr-only"}>
        {hasCategories ? `Everything in ${category.name}` : `${category.name} products`}
      </h2>

      {result.status === "database-down" ? (
        <p role="status" className="mt-4 rounded-2xl border border-dashed border-border px-6 py-10 text-center text-muted-foreground">
          We can&apos;t show these products right now. Try again in a few minutes.
        </p>
      ) : result.products.length === 0 ? (
        <div className="mt-4 rounded-2xl border border-dashed border-border px-6 py-10 text-center">
          <p className="font-bold text-foreground">
            {list === "on-sale" ? "Nothing is on sale right now." : `There's nothing in ${category.name} yet.`}
          </p>
          <p className="mt-2">
            <Link href={parent?.path ?? "/"} className="font-bold text-brand underline underline-offset-4 hover:no-underline">
              {parent ? `See everything in ${parent.name}` : "Go to the home page"}
            </Link>
          </p>
        </div>
      ) : (
        <>
          <p className={`${hasCategories ? "mt-1" : ""} text-sm text-muted-foreground`}>
            {productCount(result.total)}
            {list === "on-sale" && ", the biggest discounts first"}
          </p>
          <ul className={`mt-4 ${gridClass}`}>
            {result.products.map((product, index) => (
              <li key={product.id}>
                {/* The first row is on screen when the page opens, below categories too on wide screens */}
                <ProductCard product={product} eager={index < 4} />
              </li>
            ))}
          </ul>
          {result.products.length < result.total && (
            // Until the page asked for is known, it shows what the first page has under it
            <Suspense fallback={<ShowMore path={category.path} page={1} shown={result.products.length} total={result.total} />}>
              <MoreProducts path={category.path} searchParams={searchParams} />
            </Suspense>
          )}
        </>
      )}
    </section>
  );
}

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

// The products after the first page, up to the page in the address (?page=3), the same order as
// the first, then "Show more"
async function MoreProducts({ path, searchParams }: { path: string; searchParams: SearchParams }) {
  const asked = Number.parseInt(first((await searchParams).page) ?? "", 10);
  const page = Number.isInteger(asked) ? Math.min(Math.max(asked, 1), CATEGORY_MAX_PAGES) : 1;
  const result = await getCategoryProducts(path, page);
  if (result.status === "database-down") {
    return (
      <p role="status" className="mt-12 text-center text-sm text-muted-foreground">
        We can&apos;t show more products right now. Try again in a few minutes.
      </p>
    );
  }
  const more = result.products.slice(CATEGORY_PAGE_LIMIT);
  return (
    <>
      {more.length > 0 && (
        <ul className={`mt-8 ${gridClass}`}>
          {more.map((product) => (
            <li key={product.id}>
              <ProductCard product={product} />
            </li>
          ))}
        </ul>
      )}
      <ShowMore path={path} page={page} shown={result.products.length} total={result.total} />
    </>
  );
}

// How many show, and a link to the next page while there's more, as search has
function ShowMore({ path, page, shown, total }: { path: string; page: number; shown: number; total: number }) {
  return (
    <div className="mt-12 flex flex-col items-center gap-3">
      <p className="text-sm text-muted-foreground">
        Showing {shown} of {productCount(total)}
      </p>
      {shown < total && page < CATEGORY_MAX_PAGES && (
        <Link
          href={`${path}?page=${page + 1}`}
          scroll={false}
          className="inline-flex h-12 items-center gap-2 rounded-xl border border-primary/50 px-6 font-bold text-brand hover:bg-primary/5"
        >
          Show {Math.min(CATEGORY_PAGE_LIMIT, total - shown)} more
          <ChevronDown className="size-5" aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}

function CardSkeletons() {
  return (
    <div className={`mt-4 ${gridClass}`}>
      {Array.from({ length: 4 }, (_, index) => (
        <div key={index}>
          <Skeleton className="aspect-3/4 rounded-2xl" />
          <Skeleton className="mt-3 h-5 w-3/4" />
          <Skeleton className="mt-2 h-4 w-1/3" />
        </div>
      ))}
    </div>
  );
}

function ProductsSkeleton({ spaced }: { spaced: boolean }) {
  return (
    <Loading label="Loading products…" className={spaced ? "mt-12" : "mt-6"}>
      {spaced && <Skeleton className="mb-2 h-8 w-64" />}
      <Skeleton className="h-4 w-24" />
      <CardSkeletons />
    </Loading>
  );
}

// The breadcrumb, heading and products, before the category is known
function CategorySkeleton() {
  return (
    <Loading label="Loading…">
      <Skeleton className="h-5 w-40" />
      <Skeleton className="mt-3 h-9 w-56" />
      <Skeleton className="mt-6 h-4 w-24" />
      <CardSkeletons />
    </Loading>
  );
}
