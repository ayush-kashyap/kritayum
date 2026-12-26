import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { Plus, Search } from "lucide-react";
import { Loading, PageHeading, Skeleton } from "@/app/(shop)/account/account-ui";
import { primaryButtonClass, secondaryButtonClass } from "@/app/components/forms/styles";
import { loadAdmin } from "@/app/lib/admin";
import { COUPON_FILTERS, couponTotals, listAdminCoupons, type CouponFilter } from "@/app/lib/admin-coupons";
import { formatRupees } from "@/app/lib/cart-rules";
import { getCategoryTree } from "@/app/lib/categories";
import { COUPON_STATUS_NAMES, describeCoupon } from "@/app/lib/coupon-rules";
import { isDatabaseUnavailable } from "@/app/lib/db";
import { AdminUnavailable } from "../admin-ui";
import { conditionsText, CouponStatusBadge, datesText, scopeText, usesText } from "./coupon-ui";
import PauseButton from "./pause-button";

export const metadata: Metadata = { title: "Coupons" };

// The heading shows at once; the list loads in behind it
export const instant = true;

const FILTER_NAMES: Record<CouponFilter, string> = { all: "All", ...COUPON_STATUS_NAMES };

type ListParams = { search: string; filter: CouponFilter };

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

function readParams(params: Record<string, string | string[] | undefined>): ListParams {
  const filter = one(params.status);
  return {
    search: one(params.q).trim().slice(0, 100),
    filter: (COUPON_FILTERS as readonly string[]).includes(filter) ? (filter as CouponFilter) : "all",
  };
}

// The list's address with these choices; the defaults are left out
function listHref({ search, filter }: ListParams) {
  const params = new URLSearchParams();
  if (search) params.set("q", search);
  if (filter !== "all") params.set("status", filter);
  const query = params.toString();
  return query ? `/v1/admin/coupons?${query}` : "/v1/admin/coupons";
}

async function readList(params: ListParams) {
  try {
    const [list, totals, tree] = await Promise.all([listAdminCoupons(params), couponTotals(), getCategoryTree()]);
    return { list, totals, tree };
  } catch (error) {
    if (isDatabaseUnavailable(error)) return null;
    throw error;
  }
}

async function CouponList({ searchParams }: { searchParams: PageProps<"/v1/admin/coupons">["searchParams"] }) {
  const raw = await searchParams;
  const params = readParams(raw);
  const admin = await loadAdmin("coupons", listHref(params));
  const found = admin && (await readList(params));
  if (!found) return <AdminUnavailable />;
  const { list, totals, tree } = found;
  const { coupons, counts } = list;
  const added = one(raw.added) === "1";
  const deleted = one(raw.deleted) === "1";

  const stats = [
    { label: "Running now", value: totals.running.toLocaleString("en-IN") },
    { label: "Orders with a coupon", value: totals.uses.toLocaleString("en-IN") },
    { label: "Taken off in all", value: formatRupees(totals.discountGiven) },
  ];

  return (
    <>
      {(added || deleted) && (
        <p role="status" className="mb-6 rounded-xl bg-primary/10 px-4 py-3 text-sm font-bold text-brand">
          {added ? "Coupon added. Customers can use it as soon as it starts." : "Coupon deleted. Orders that used it keep it."}
        </p>
      )}

      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
        {stats.map((stat) => (
          <li key={stat.label} className="rounded-2xl border bg-card p-5">
            <span className="block text-3xl font-bold text-brand">{stat.value}</span>
            <span className="mt-1 block text-sm text-muted-foreground">{stat.label}</span>
          </li>
        ))}
      </ul>

      <div className="mt-8 flex flex-col gap-4">
        <nav aria-label="Show coupons">
          <ul className="flex flex-wrap gap-2">
            {COUPON_FILTERS.map((filter) => {
              const current = filter === params.filter;
              return (
                <li key={filter}>
                  <Link
                    href={listHref({ ...params, filter })}
                    aria-current={current ? "page" : undefined}
                    className={`inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
                      current ? "border-primary bg-primary text-primary-foreground" : "border-primary/40 text-brand hover:bg-primary/5"
                    }`}
                  >
                    {FILTER_NAMES[filter]}
                    <span className={current ? "opacity-80" : "text-muted-foreground"}>{counts[filter]}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <Form action="/v1/admin/coupons" role="search" className="flex w-full gap-2 lg:max-w-md">
          {params.filter !== "all" && <input type="hidden" name="status" value={params.filter} />}
          <label htmlFor="coupon-search" className="sr-only">
            Search coupons
          </label>
          <input
            id="coupon-search"
            name="q"
            type="search"
            defaultValue={params.search}
            placeholder="Code or description"
            className="h-11 min-w-0 flex-1 rounded-xl border border-primary/50 bg-transparent px-4 text-base placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-ring/60 focus:outline-none"
          />
          <button type="submit" className={`${secondaryButtonClass} h-11 px-4`}>
            <Search className="size-4" aria-hidden="true" />
            <span className="sr-only">Search</span>
          </button>
        </Form>
      </div>

      {coupons.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed p-8 text-center">
          {counts.all === 0 ? (
            <>
              <p className="font-bold text-brand">No coupons yet</p>
              <p className="mx-auto mt-2 max-w-prose text-muted-foreground">
                Make a code for money off: a percentage, a fixed amount, buy one get one, or free shipping. You choose who can use
                it, on what, and for how long.
              </p>
              <Link href="/v1/admin/coupons/new" className={`${primaryButtonClass} mx-auto mt-5 inline-flex`}>
                <Plus className="size-5" aria-hidden="true" />
                Create your first coupon
              </Link>
            </>
          ) : (
            <p className="text-muted-foreground">
              No coupons match{params.search ? <> &ldquo;{params.search}&rdquo;</> : " this choice"}.{" "}
              <Link href="/v1/admin/coupons" className="font-bold text-brand underline underline-offset-4">
                Show all coupons
              </Link>
            </p>
          )}
        </div>
      ) : (
        // relative: so the hidden labels inside are clipped too, rather than widening the page on phones
        <div className="relative mt-6 overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full min-w-[64rem] text-left">
            <caption className="sr-only">Coupons, newest first</caption>
            <thead className="border-b text-xs tracking-wider text-muted-foreground uppercase">
              <tr>
                <th scope="col" className="px-4 py-3 font-bold">
                  Code
                </th>
                <th scope="col" className="px-4 py-3 font-bold">
                  Offer
                </th>
                <th scope="col" className="px-4 py-3 font-bold">
                  Dates
                </th>
                <th scope="col" className="px-4 py-3 font-bold">
                  Used
                </th>
                <th scope="col" className="px-4 py-3 font-bold">
                  Status
                </th>
                <th scope="col" className="px-4 py-3 font-bold">
                  <span className="sr-only">Pause or resume</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y text-sm">
              {coupons.map(({ coupon, status }) => {
                const conditions = conditionsText(coupon);
                return (
                  <tr key={coupon.id}>
                    <td className="max-w-64 px-4 py-3">
                      <Link
                        href={`/v1/admin/coupons/${coupon.id}`}
                        className="font-mono text-base font-bold tracking-wider text-brand hover:underline"
                      >
                        {coupon.code}
                      </Link>
                      {coupon.description && <span className="block truncate text-muted-foreground">{coupon.description}</span>}
                    </td>
                    <td className="max-w-72 px-4 py-3">
                      <span className="block font-bold">{describeCoupon(coupon)}</span>
                      <span className="block text-muted-foreground">
                        {[scopeText(coupon, tree), conditions].filter(Boolean).join(" · ")}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">{datesText(coupon)}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="block">{usesText(coupon)}</span>
                      {coupon.discountGiven > 0 && (
                        <span className="block text-muted-foreground">{formatRupees(coupon.discountGiven)} off</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        <CouponStatusBadge status={status} />
                        {coupon.listed && (
                          <span className="inline-flex rounded-full border border-primary/40 px-2.5 py-0.5 text-xs font-bold whitespace-nowrap text-brand">
                            In cart offers
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <PauseButton id={coupon.id} code={coupon.code} active={coupon.active} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function ListSkeleton() {
  return (
    <Loading label="Loading coupons…">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
        {[0, 1, 2].map((card) => (
          <Skeleton key={card} className="h-24 rounded-2xl" />
        ))}
      </div>
      <div className="mt-8 flex flex-wrap gap-2">
        {Array.from({ length: 6 }, (_, index) => (
          <Skeleton key={index} className="h-9 w-24 rounded-full" />
        ))}
      </div>
      <Skeleton className="mt-6 h-80 rounded-2xl" />
    </Loading>
  );
}

export default function AdminCouponsPage({ searchParams }: PageProps<"/v1/admin/coupons">) {
  return (
    <>
      <PageHeading
        title="Coupons"
        description="Codes customers enter at the cart for money off. Open one to change it or see the orders that used it."
        action={
          <Link href="/v1/admin/coupons/new" className={primaryButtonClass}>
            <Plus className="size-5" aria-hidden="true" />
            New coupon
          </Link>
        }
      />
      <div className="mt-8">
        <Suspense fallback={<ListSkeleton />}>
          <CouponList searchParams={searchParams} />
        </Suspense>
      </div>
    </>
  );
}
