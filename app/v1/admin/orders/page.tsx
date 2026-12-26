import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { ChevronLeft, ChevronRight, Printer, Search } from "lucide-react";
import { formatPhone, Loading, PageHeading, Skeleton } from "@/app/(shop)/account/account-ui";
import { OrderStatusBadge } from "@/app/(shop)/account/orders/order-ui";
import { secondaryButtonClass } from "@/app/components/forms/styles";
import { loadAdmin } from "@/app/lib/admin";
import { countAdminOrders, listAdminOrders, ORDER_FILTERS, PAGE_SIZE, type OrderFilter } from "@/app/lib/admin-orders";
import { formatRupees } from "@/app/lib/cart-rules";
import { isDatabaseUnavailable } from "@/app/lib/db";
import { ORDER_STATUS_NAMES, PAYMENT_METHOD_NAMES } from "@/app/lib/order-rules";
import { MAX_RECEIPTS } from "@/app/lib/receipts";
import { getShopSettings } from "@/app/lib/shop-settings";
import { AdminUnavailable, formatDateTime } from "../admin-ui";
import { canUse } from "@/app/lib/staff-roles";
import CancellationCharge from "./cancellation-charge";

export const metadata: Metadata = { title: "Orders" };

// The heading shows at once; the list loads in behind it
export const instant = true;

const FILTER_NAMES: Record<OrderFilter, string> = {
  all: "All",
  placed: ORDER_STATUS_NAMES.placed,
  packed: ORDER_STATUS_NAMES.packed,
  shipped: ORDER_STATUS_NAMES.shipped,
  "out-for-delivery": ORDER_STATUS_NAMES["out-for-delivery"],
  delivered: ORDER_STATUS_NAMES.delivered,
  cancelled: ORDER_STATUS_NAMES.cancelled,
  requests: "Return requests",
  refunds: "Refunds due",
};

type ListParams = { search: string; filter: OrderFilter; page: number };

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

function readParams(params: Record<string, string | string[] | undefined>): ListParams {
  const filter = one(params.status);
  return {
    search: one(params.q).trim().slice(0, 100),
    filter: (ORDER_FILTERS as readonly string[]).includes(filter) ? (filter as OrderFilter) : "all",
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
  return query ? `/v1/admin/orders?${query}` : "/v1/admin/orders";
}

async function readList(params: ListParams) {
  try {
    const [list, counts, settings] = await Promise.all([listAdminOrders(params), countAdminOrders(), getShopSettings()]);
    return { list, counts, settings };
  } catch (error) {
    if (isDatabaseUnavailable(error)) return null;
    throw error;
  }
}

async function OrderList({ searchParams }: { searchParams: PageProps<"/v1/admin/orders">["searchParams"] }) {
  const params = readParams(await searchParams);
  const admin = await loadAdmin("orders", listHref(params));
  const found = admin && (await readList(params));
  if (!found) return <AdminUnavailable />;
  const { list, counts, settings } = found;
  const { orders, total, page, pageCount } = list;
  const first = (page - 1) * PAGE_SIZE + 1;

  return (
    <>
      <div className="flex flex-col gap-4">
        <nav aria-label="Show orders">
          <ul className="flex flex-wrap gap-2">
            {ORDER_FILTERS.map((filter) => {
              const current = filter === params.filter;
              return (
                <li key={filter}>
                  <Link
                    href={listHref({ ...params, filter, page: 1 })}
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

        <div className="flex flex-wrap items-center gap-3">
          <Form action="/v1/admin/orders" role="search" className="flex w-full gap-2 lg:max-w-md">
            {params.filter !== "all" && <input type="hidden" name="status" value={params.filter} />}
            <label htmlFor="order-search" className="sr-only">
              Search orders
            </label>
            <input
              id="order-search"
              name="q"
              type="search"
              defaultValue={params.search}
              placeholder="Order number, name, mobile, email, coupon or tracking number"
              className="h-11 min-w-0 flex-1 rounded-xl border border-primary/50 bg-transparent px-4 text-base placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-ring/60 focus:outline-none"
            />
            <button type="submit" className={`${secondaryButtonClass} h-11 px-4`}>
              <Search className="size-4" aria-hidden="true" />
              <span className="sr-only">Search</span>
            </button>
          </Form>
          {(params.filter === "placed" || params.filter === "packed") && counts[params.filter] > 0 && (
            <Link href={`/v1/admin/orders/receipts?status=${params.filter}`} className={`${secondaryButtonClass} h-11`}>
              <Printer className="size-4" aria-hidden="true" />
              Print {counts[params.filter] === 1 ? "its receipt" : `all ${Math.min(counts[params.filter], MAX_RECEIPTS)} receipts`}
            </Link>
          )}
        </div>
      </div>

      {orders.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed p-8 text-center">
          {counts.all === 0 ? (
            <p className="font-bold text-brand">No orders yet</p>
          ) : (
            <p className="text-muted-foreground">
              No orders match{params.search ? <> &ldquo;{params.search}&rdquo;</> : " this choice"}.{" "}
              <Link href="/v1/admin/orders" className="font-bold text-brand underline underline-offset-4">
                Show all orders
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
                Orders {first} to {first + orders.length - 1} of {total}, newest first
              </caption>
              <thead className="border-b text-xs tracking-wider text-muted-foreground uppercase">
                <tr>
                  <th scope="col" className="px-4 py-3 font-bold">
                    Order
                  </th>
                  <th scope="col" className="px-4 py-3 font-bold">
                    Customer
                  </th>
                  <th scope="col" className="px-4 py-3 font-bold">
                    Total
                  </th>
                  <th scope="col" className="px-4 py-3 font-bold">
                    Payment
                  </th>
                  <th scope="col" className="px-4 py-3 font-bold">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y text-sm">
                {orders.map((order) => (
                  <tr key={order.number}>
                    <td className="px-4 py-3">
                      <Link href={`/v1/admin/orders/${order.number}`} className="text-base font-bold text-brand hover:underline">
                        {order.number}
                      </Link>
                      <span className="block whitespace-nowrap text-muted-foreground">{formatDateTime(order.placedAt)}</span>
                    </td>
                    <td className="max-w-72 px-4 py-3">
                      <span className="block truncate font-bold">{order.name}</span>
                      <span className="block truncate text-muted-foreground">
                        {[formatPhone(order.phone), order.email].filter(Boolean).join(" · ")}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="font-bold">{formatRupees(order.total)}</span>
                      <span className="block text-muted-foreground">
                        {order.count} {order.count === 1 ? "item" : "items"}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">{PAYMENT_METHOD_NAMES[order.paymentMethod]}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        <OrderStatusBadge status={order.status} />
                        {order.requests > 0 && (
                          <span className="inline-flex rounded-full border border-primary/40 px-2.5 py-0.5 text-xs font-bold whitespace-nowrap text-brand">
                            {order.requests} {order.requests === 1 ? "request" : "requests"}
                          </span>
                        )}
                        {order.refundDue && (
                          <span className="inline-flex rounded-full border border-destructive/50 px-2.5 py-0.5 text-xs font-bold whitespace-nowrap text-destructive">
                            Refund due
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <nav aria-label="Pages" className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
            <p className="text-muted-foreground">
              Showing {first}–{first + orders.length - 1} of {total}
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

      {/* A shop setting, so only for roles that can change the settings */}
      {admin && canUse(admin.role, "settings") && (
        <div className="mt-10 max-w-2xl">
          <CancellationCharge charge={settings.cancellationCharge} />
        </div>
      )}
    </>
  );
}

function ListSkeleton() {
  return (
    <Loading label="Loading orders…">
      <div className="flex flex-wrap gap-2">
        {Array.from({ length: 6 }, (_, index) => (
          <Skeleton key={index} className="h-9 w-28 rounded-full" />
        ))}
      </div>
      <Skeleton className="mt-6 h-96 rounded-2xl" />
    </Loading>
  );
}

export default function AdminOrdersPage({ searchParams }: PageProps<"/v1/admin/orders">) {
  return (
    <>
      <PageHeading title="Orders" description="Every order placed in the shop. Open one to move it along, cancel it or note a refund." />
      <div className="mt-8">
        <Suspense fallback={<ListSkeleton />}>
          <OrderList searchParams={searchParams} />
        </Suspense>
      </div>
    </>
  );
}
