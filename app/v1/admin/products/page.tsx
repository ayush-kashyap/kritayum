import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { ChevronLeft, ChevronRight, Plus, Search } from "lucide-react";
import { Loading, PageHeading, Skeleton } from "@/app/(shop)/account/account-ui";
import { primaryButtonClass, secondaryButtonClass } from "@/app/components/forms/styles";
import { loadAdmin } from "@/app/lib/admin";
import { listAdminProducts, PAGE_SIZE, PRODUCT_FILTERS, type ProductFilter } from "@/app/lib/admin-products";
import { getCategoryTree } from "@/app/lib/categories";
import { categoryLabel } from "@/app/lib/category-tree";
import { isDatabaseUnavailable } from "@/app/lib/db";
import type { AdminProduct } from "@/app/lib/product-form";
import { LOW_STOCK } from "@/app/lib/stock";
import { AdminUnavailable, formatDate, PriceText, ProductThumb, StatusBadge } from "../admin-ui";
import DeleteProductButton from "./delete-product-button";
import VisibilityButton from "./visibility-button";

export const metadata: Metadata = { title: "Products" };

// The heading shows at once; the list loads in behind it
export const instant = true;

const FILTER_NAMES: Record<ProductFilter, string> = {
  all: "All",
  visible: "In the shop",
  hidden: "Hidden",
  "on-sale": "With a discount",
};

type ListParams = { search: string; filter: ProductFilter; page: number };

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

function readParams(params: Record<string, string | string[] | undefined>): ListParams {
  const filter = one(params.status);
  return {
    search: one(params.q).trim().slice(0, 100),
    filter: (PRODUCT_FILTERS as readonly string[]).includes(filter) ? (filter as ProductFilter) : "all",
    page: Math.max(1, Number.parseInt(one(params.page), 10) || 1),
  };
}

// The list's address with these choices; the defaults are left out
function listHref({ search, filter, page }: ListParams) {
  const params = new URLSearchParams();
  if (search) params.set("q", search);
  if (filter !== "all") params.set("status", filter);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/v1/admin/products?${query}` : "/v1/admin/products";
}

async function readList(params: ListParams) {
  try {
    return await listAdminProducts(params);
  } catch (error) {
    if (isDatabaseUnavailable(error)) return null;
    throw error;
  }
}

async function ProductList({ searchParams }: { searchParams: PageProps<"/v1/admin/products">["searchParams"] }) {
  const rawParams = await searchParams;
  const params = readParams(rawParams);
  const admin = await loadAdmin("products", listHref(params));
  const list = admin && (await readList(params));
  if (!list) return <AdminUnavailable />;
  const { products, total, page, pageCount } = list;
  const categories = await getCategoryTree();
  const first = (page - 1) * PAGE_SIZE + 1;

  return (
    <>
      {one(rawParams.deleted) === "1" && (
        <p role="status" className="mb-5 rounded-xl border bg-card px-4 py-3">
          The product was deleted.
        </p>
      )}
      {/* After adding a product, which is first in the list (newest first) */}
      {(one(rawParams.added) === "visible" || one(rawParams.added) === "hidden") && (
        <p role="status" className="mb-5 rounded-xl border bg-card px-4 py-3">
          Product added.{" "}
          {one(rawParams.added) === "visible" ? "It's in the shop now." : "It's hidden from the shop until you show it."}
        </p>
      )}

      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <nav aria-label="Show products">
          <ul className="flex flex-wrap gap-2">
            {PRODUCT_FILTERS.map((filter) => {
              const current = filter === params.filter;
              return (
                <li key={filter}>
                  <Link
                    href={listHref({ ...params, filter, page: 1 })}
                    aria-current={current ? "page" : undefined}
                    className={`inline-flex rounded-full border px-4 py-1.5 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
                      current ? "border-primary bg-primary text-primary-foreground" : "border-primary/40 text-brand hover:bg-primary/5"
                    }`}
                  >
                    {FILTER_NAMES[filter]}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <Form action="/v1/admin/products" role="search" className="flex w-full gap-2 lg:max-w-sm">
          {params.filter !== "all" && <input type="hidden" name="status" value={params.filter} />}
          <label htmlFor="product-search" className="sr-only">
            Search products
          </label>
          <input
            id="product-search"
            name="q"
            type="search"
            defaultValue={params.search}
            placeholder="Name, slug or colour"
            className="h-11 min-w-0 flex-1 rounded-xl border border-primary/50 bg-transparent px-4 text-base placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-ring/60 focus:outline-none"
          />
          <button type="submit" className={`${secondaryButtonClass} h-11 px-4`}>
            <Search className="size-4" aria-hidden="true" />
            <span className="sr-only">Search</span>
          </button>
        </Form>
      </div>

      {products.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed p-8 text-center">
          {total === 0 && !params.search && params.filter === "all" ? (
            <>
              <p className="font-bold text-brand">No products yet</p>
              <p className="mt-1 text-muted-foreground">The home page shows sample products until you add one.</p>
            </>
          ) : (
            <p className="text-muted-foreground">
              No products match{params.search ? <> &ldquo;{params.search}&rdquo;</> : " this choice"}.{" "}
              <Link href="/v1/admin/products" className="font-bold text-brand underline underline-offset-4">
                Show all products
              </Link>
            </p>
          )}
        </div>
      ) : (
        <>
          {/* relative: so the hidden labels inside are clipped too, rather than widening the page on phones */}
          <div className="relative mt-6 overflow-x-auto rounded-2xl border bg-card">
            <table className="w-full min-w-[60rem] text-left">
              <caption className="sr-only">
                Products {first} to {first + products.length - 1} of {total}, newest first
              </caption>
              <thead className="border-b text-xs tracking-wider text-muted-foreground uppercase">
                <tr>
                  <th scope="col" className="px-4 py-3 font-bold">
                    Product
                  </th>
                  <th scope="col" className="px-4 py-3 font-bold">
                    Category
                  </th>
                  <th scope="col" className="px-4 py-3 font-bold">
                    Price
                  </th>
                  <th scope="col" className="px-4 py-3 font-bold">
                    Sizes
                  </th>
                  <th scope="col" className="px-4 py-3 font-bold">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-3 font-bold">
                    Updated
                  </th>
                  <th scope="col" className="px-4 py-3">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y text-sm">
                {products.map((product) => (
                  <tr key={product.id}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <ProductThumb images={product.images} />
                        <div className="min-w-0">
                          <Link
                            href={`/v1/admin/products/${product.id}`}
                            className="block max-w-xs truncate text-base font-bold text-brand hover:underline"
                          >
                            {product.name}
                          </Link>
                          <span className="block max-w-xs truncate text-muted-foreground">
                            {[product.colour, product.slug].filter(Boolean).join(" · ")}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="max-w-56 px-4 py-3">
                      {/* Products added before categories, or whose category left the menu, need one chosen */}
                      {product.category ? (
                        (categoryLabel(categories, product.category) ?? <span className="text-destructive">Not in the menu any more</span>)
                      ) : (
                        <span className="text-destructive">No category</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <PriceText price={product.price} mrp={product.mrp} />
                    </td>
                    <td className="max-w-48 px-4 py-3">
                      <span className="block truncate">{product.sizes.join(", ")}</span>
                      <StockSummary product={product} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge visible={product.visible} />
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">{formatDate(product.updatedAt)}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-start justify-end gap-2">
                        <VisibilityButton id={product.id} name={product.name} visible={product.visible} />
                        <DeleteProductButton id={product.id} name={product.name} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <nav aria-label="Pages" className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
            <p className="text-muted-foreground">
              Showing {first}–{first + products.length - 1} of {total}
            </p>
            {pageCount > 1 && (
              <div className="flex gap-2">
                {page > 1 && (
                  <Link href={listHref({ ...params, page: page - 1 })} className={`${secondaryButtonClass} h-10 px-3 text-sm`}>
                    <ChevronLeft className="size-4" aria-hidden="true" />
                    Previous
                  </Link>
                )}
                {page < pageCount && (
                  <Link href={listHref({ ...params, page: page + 1 })} className={`${secondaryButtonClass} h-10 px-3 text-sm`}>
                    Next
                    <ChevronRight className="size-4" aria-hidden="true" />
                  </Link>
                )}
              </div>
            )}
          </nav>
        </>
      )}
    </>
  );
}

function ListSkeleton() {
  return (
    <Loading label="Loading products…">
      <div className="flex flex-wrap gap-2">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-9 w-28 rounded-full" />
        ))}
      </div>
      <Skeleton className="mt-6 h-96 rounded-2xl" />
    </Loading>
  );
}

export default function AdminProductsPage({ searchParams }: PageProps<"/v1/admin/products">) {
  return (
    <>
      <PageHeading
        title="Products"
        description="Everything the shop sells. Hidden products stay saved but don't show on the site."
        action={
          <Link href="/v1/admin/products/new" className={primaryButtonClass}>
            <Plus className="size-5" aria-hidden="true" />
            Add product
          </Link>
        }
      />
      <div className="mt-8">
        <Suspense fallback={<ListSkeleton />}>
          <ProductList searchParams={searchParams} />
        </Suspense>
      </div>
    </>
  );
}

// How its stock stands: sizes sold out and running low, or that it isn't counted
function StockSummary({ product }: { product: AdminProduct }) {
  if (!product.trackStock) return <span className="block text-xs text-muted-foreground">Stock not counted</span>;
  const gone = product.sizes.filter((size) => (product.stock[size] ?? 0) <= 0);
  const low = product.sizes.filter((size) => {
    const left = product.stock[size] ?? 0;
    return left > 0 && left <= LOW_STOCK;
  });
  if (gone.length === 0 && low.length === 0) {
    const total = product.sizes.reduce((sum, size) => sum + (product.stock[size] ?? 0), 0);
    return <span className="block text-xs text-muted-foreground">{total.toLocaleString("en-IN")} in stock</span>;
  }
  return (
    <span className="block text-xs font-bold">
      {gone.length > 0 && (
        <span className="block text-destructive">{gone.length === product.sizes.length ? "Sold out" : `Sold out: ${gone.join(", ")}`}</span>
      )}
      {low.length > 0 && (
        <span className="block text-amber-700 dark:text-amber-400">Low: {low.map((size) => `${size} (${product.stock[size]})`).join(", ")}</span>
      )}
    </span>
  );
}
