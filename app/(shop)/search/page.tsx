import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChevronDown, SearchX } from "lucide-react";
import ProductCard from "@/app/components/product-card";
import { getCategoryTree } from "@/app/lib/categories";
import { menuTopItems } from "@/app/lib/category-tree";
import { SEARCH_MAX_PAGES, SEARCH_PAGE_SIZE, searchProducts, type SearchFacet } from "@/app/lib/product-search";
import { getHomeProducts } from "@/app/lib/products";
import { isSearchSort, SEARCH_SORTS, tidyQuery, type SearchSort as Sort } from "@/app/lib/search-terms";
import { Loading, Skeleton } from "../account/account-ui";
import SearchSort from "./search-sort";

export const metadata: Metadata = {
  title: "Search | Kritayum",
  // Search results change all the time, so they're kept out of search engines
  robots: { index: false },
};

// Grid of 2 columns on phones, 3 on tablets and 4 on wider screens, as ProductCard expects
const gridClass = "grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-5 md:grid-cols-3 lg:grid-cols-4";
const headingClass = "text-3xl font-semibold wrap-break-word text-foreground";
const chipClass = "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-bold whitespace-nowrap";

type Search = { query: string; sort: Sort; category: string | null; page: number };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

// What the address asks for. Anything odd falls back to the default rather than failing.
function readSearch(params: Record<string, string | string[] | undefined>): Search {
  const sort = first(params.sort);
  const category = first(params.in);
  const page = Number.parseInt(first(params.page) ?? "", 10);
  return {
    query: tidyQuery(first(params.q)),
    sort: isSearchSort(sort) ? sort : "relevance",
    category: category && category.startsWith("/") && category.length <= 200 ? category : null,
    page: Number.isInteger(page) ? Math.min(Math.max(page, 1), SEARCH_MAX_PAGES) : 1,
  };
}

// The address of a search, leaving out what's the default
function searchHref({ query, sort, category, page }: Search) {
  const params = new URLSearchParams({ q: query });
  if (sort !== "relevance") params.set("sort", sort);
  if (category) params.set("in", category);
  if (page > 1) params.set("page", String(page));
  return `/search?${params}`;
}

const productCount = (count: number) => `${count} ${count === 1 ? "product" : "products"}`;

export default function SearchPage({ searchParams }: PageProps<"/search">) {
  return (
    <main className="mx-auto w-full max-w-7xl px-4 pt-6 pb-16 sm:pt-8">
      <Suspense fallback={<SearchSkeleton />}>
        <SearchContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function SearchContent({ searchParams }: Pick<PageProps<"/search">, "searchParams">) {
  const search = readSearch(await searchParams);
  if (!search.query) return <StartSearching />;
  return (
    <>
      <p className="text-sm font-bold tracking-[0.2em] text-muted-foreground uppercase">Search</p>
      <h1 className={`mt-1 ${headingClass}`}>Results for &ldquo;{search.query}&rdquo;</h1>
      {/* A new search, order or category shows the placeholder; "Show more" keeps what's there while it loads */}
      <Suspense key={`${search.query}|${search.sort}|${search.category}`} fallback={<ResultsSkeleton />}>
        <Results search={search} />
      </Suspense>
    </>
  );
}

async function Results({ search }: { search: Search }) {
  const result = await searchProducts(search.query, search.sort, search.category, search.page);

  if (result.status === "database-down") {
    return (
      <p role="status" className="mt-6 rounded-2xl border border-dashed px-6 py-10 text-center text-muted-foreground">
        We can&apos;t search right now. Try again in a few minutes.
      </p>
    );
  }
  if (result.status === "no-terms" || result.allTotal === 0) return <NoResults query={search.query} words={result.status !== "no-terms"} />;

  const { category } = result;
  const sortHrefs = Object.fromEntries(SEARCH_SORTS.map((sort) => [sort, searchHref({ ...search, sort, page: 1 })])) as Record<Sort, string>;
  const facetHref = (facet: SearchFacet | null) => searchHref({ ...search, category: facet?.path ?? null, page: 1 });

  return (
    <section aria-labelledby="search-results-title" className="mt-2">
      <h2 id="search-results-title" className="sr-only">
        Results
      </h2>
      <p role="status" className="text-muted-foreground">
        {category ? `${productCount(result.total)} in ${category.label}` : productCount(result.total)}
      </p>

      <div className="mt-6 flex flex-col gap-4 border-y py-4 md:flex-row md:items-center md:justify-between">
        {result.facets.length > 1 || category ? (
          <nav aria-label="Narrow to a category" className="-mx-4 min-w-0 md:mx-0">
            <ul className="flex gap-2 overflow-x-auto px-4 pb-1 md:flex-wrap md:overflow-visible md:px-0 md:pb-0">
              {[null, ...result.facets].map((facet) => {
                const current = (facet?.path ?? null) === (category?.path ?? null);
                return (
                  <li key={facet?.path ?? "all"}>
                    <Link
                      href={facetHref(facet)}
                      scroll={false}
                      aria-current={current ? "page" : undefined}
                      className={`${chipClass} ${current ? "border-primary bg-primary text-primary-foreground" : "border-primary/40 text-brand hover:bg-primary/5"}`}
                    >
                      {facet ? facet.label.split(" › ").slice(-2).join(" › ") : "All"}
                      <span className={current ? "opacity-80" : "font-normal text-muted-foreground"}>{facet ? facet.count : result.allTotal}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        ) : (
          <span />
        )}
        <div className="shrink-0">
          <SearchSort sort={search.sort} hrefFor={sortHrefs} />
        </div>
      </div>

      <ul className={`mt-8 ${gridClass}`}>
        {result.products.map((product, index) => (
          <li key={product.id}>
            <ProductCard product={product} eager={index < 4} />
          </li>
        ))}
      </ul>

      <div className="mt-12 flex flex-col items-center gap-3">
        <p className="text-sm text-muted-foreground">
          Showing {result.products.length} of {productCount(result.total)}
        </p>
        {result.hasMore && (
          <Link
            href={searchHref({ ...search, page: search.page + 1 })}
            scroll={false}
            className="inline-flex h-12 items-center gap-2 rounded-xl border border-primary/50 px-6 font-bold text-brand hover:bg-primary/5"
          >
            Show {Math.min(SEARCH_PAGE_SIZE, result.total - result.products.length)} more
            <ChevronDown className="size-5" aria-hidden="true" />
          </Link>
        )}
      </div>
    </section>
  );
}

// The shop's departments, as the menu shows them, as somewhere to go instead
async function Departments({ title }: { title: string }) {
  const tree = menuTopItems(await getCategoryTree());
  return (
    <section aria-labelledby="search-departments" className="mt-10">
      <h2 id="search-departments" className="text-sm font-bold tracking-[0.15em] text-brand uppercase">
        {title}
      </h2>
      <ul className="mt-3 flex flex-wrap gap-2">
        {tree.map((category) => (
          <li key={category.path}>
            <Link href={category.path} className={`${chipClass} border-primary/40 text-brand hover:bg-primary/5`}>
              {category.name}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

async function NoResults({ query, words }: { query: string; words: boolean }) {
  const home = await getHomeProducts();
  const newest = home.status === "ok" ? home.newArrivals.slice(0, 4) : [];
  return (
    <>
      <div className="mt-6 flex flex-col items-start gap-4 rounded-2xl border bg-card p-6 sm:flex-row sm:p-8">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary/10 text-brand">
          <SearchX className="size-6" aria-hidden="true" />
        </span>
        <div>
          <p role="status" className="text-lg font-bold">
            {words ? <>Nothing matches &ldquo;{query}&rdquo;.</> : "Search with words, like a product or a colour."}
          </p>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-muted-foreground marker:text-brand">
            <li>Check the spelling.</li>
            <li>Try fewer words, or more general ones: &ldquo;shirt&rdquo; rather than &ldquo;striped linen shirt&rdquo;.</li>
            <li>Search for a colour, a fabric or a kind of clothing, like &ldquo;maroon&rdquo;, &ldquo;cotton&rdquo; or &ldquo;kurta&rdquo;.</li>
          </ul>
        </div>
      </div>
      <Departments title="Or browse" />
      {newest.length > 0 && (
        <section aria-labelledby="search-new" className="mt-12">
          <h2 id="search-new" className="text-2xl font-semibold text-brand">
            New arrivals
          </h2>
          <ul className={`mt-4 ${gridClass}`}>
            {newest.map((product) => (
              <li key={product.id}>
                <ProductCard product={product} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

// /search with nothing searched for
function StartSearching() {
  return (
    <>
      <h1 className={headingClass}>Search</h1>
      <p className="mt-2 text-muted-foreground">Type what you&apos;re looking for in the search box: a product, a colour, a fabric.</p>
      <Departments title="Or browse" />
    </>
  );
}

function ResultsSkeleton() {
  return (
    <Loading label="Searching…" className="mt-2">
      <Skeleton className="h-5 w-28" />
      <div className="mt-6 flex items-center justify-between border-y py-4">
        <div className="flex gap-2">
          <Skeleton className="h-9 w-16 rounded-full" />
          <Skeleton className="h-9 w-28 rounded-full" />
          <Skeleton className="hidden h-9 w-24 rounded-full sm:block" />
        </div>
        <Skeleton className="h-10 w-40 rounded-full" />
      </div>
      <div className={`mt-8 ${gridClass}`}>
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

function SearchSkeleton() {
  return (
    <>
      <Skeleton className="h-4 w-20" />
      <Skeleton className="mt-2 h-9 w-72 max-w-full" />
      <ResultsSkeleton />
    </>
  );
}
