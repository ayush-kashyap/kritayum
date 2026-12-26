import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Bell, CreditCard, ShoppingCart } from "lucide-react";
import { PageHeading, Skeleton } from "@/app/(shop)/account/account-ui";
import { loadAdmin } from "@/app/lib/admin";
import {
  abandonedCarts,
  checkoutFunnel,
  INSIGHT_PERIODS,
  leftCheckouts,
  PAGE_SIZE,
  readPage,
  readPeriod,
  restockDemand,
  STILL_THERE_MS,
  type InsightCustomer,
  type InsightPeriod,
} from "@/app/lib/admin-insights";
import { formatRupees } from "@/app/lib/cart-rules";
import { isDatabaseUnavailable } from "@/app/lib/db";
import { AdminUnavailable, formatDate, formatDateTime, ProductThumb } from "../admin-ui";
import { Card, Empty, SectionSkeleton, Tile, Unavailable } from "../dashboard";

export const metadata: Metadata = { title: "Insights" };

// The heading shows at once; the numbers load in behind it
export const instant = true;

type Params = Record<string, string | string[] | undefined>;

// This page's address with some of its settings changed
function hrefWith(params: Params, changes: Record<string, string | number | null>) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (typeof value === "string") query.set(key, value);
  for (const [key, value] of Object.entries(changes)) {
    if (value === null) query.delete(key);
    else query.set(key, String(value));
  }
  const text = query.toString();
  return `/v1/admin/insights${text ? `?${text}` : ""}`;
}

const percent = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "–");
const stillMinutes = STILL_THERE_MS / 60_000;

async function orNull<T>(load: () => Promise<T>): Promise<T | null> {
  try {
    return await load();
  } catch (error) {
    if (isDatabaseUnavailable(error)) return null;
    throw error;
  }
}

function SectionHeading({ id, icon: Icon, title, children }: { id: string; icon: typeof Bell; title: string; children?: ReactNode }) {
  return (
    <div>
      <h2 id={id} className="flex items-center gap-2 text-xl font-bold text-brand">
        <Icon className="size-5" aria-hidden="true" />
        {title}
      </h2>
      {children && <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{children}</p>}
    </div>
  );
}

// Who a customer is, and how to reach them
function CustomerCell({ customer }: { customer: InsightCustomer }) {
  return (
    <td className="max-w-64 px-4 py-3 align-top">
      <span className="block truncate font-bold">{customer.name ?? (customer.email ? customer.email : "Deleted account")}</span>
      {customer.email && (
        <a href={`mailto:${customer.email}`} className="block truncate text-muted-foreground hover:text-brand hover:underline">
          {customer.email}
        </a>
      )}
      {customer.phone && (
        <a href={`tel:${customer.phone}`} className="block text-muted-foreground hover:text-brand hover:underline">
          {customer.phone}
        </a>
      )}
    </td>
  );
}

function Pages({ params, param, page, total, label }: { params: Params; param: string; page: number; total: number; label: string }) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (pages === 1) return null;
  const link = "rounded-lg border px-3 py-1.5 font-bold text-brand hover:border-primary";
  return (
    <nav aria-label={label} className="flex items-center justify-between gap-3 border-t px-5 py-3 text-sm">
      <span className="text-muted-foreground">
        Page {Math.min(page, pages)} of {pages}
      </span>
      <span className="flex gap-2">
        {page > 1 && (
          <Link href={hrefWith(params, { [param]: page - 1 })} className={link} scroll={false}>
            Previous
          </Link>
        )}
        {page < pages && (
          <Link href={hrefWith(params, { [param]: page + 1 })} className={link} scroll={false}>
            Next
          </Link>
        )}
      </span>
    </nav>
  );
}

const th = "px-4 py-3 font-bold";

async function CheckoutSection({ params, period }: { params: Params; period: InsightPeriod }) {
  const page = readPage(params.left);
  const data = await orNull(() => Promise.all([checkoutFunnel(period), leftCheckouts(period, page)]));
  if (!data) return <Unavailable what="Checkouts" />;
  const [funnel, left] = data;
  return (
    <section aria-labelledby="checkouts" className="flex flex-col gap-4">
      <SectionHeading id="checkouts" icon={CreditCard} title="Left at checkout">
        Signed-in customers who opened checkout in the last {period} days, and how far they got. Each customer counts once a day. Someone is counted
        as having left {stillMinutes} minutes after they were last there.
        {funnel.countedFrom && ` Counted since ${formatDate(funnel.countedFrom)}, when this began.`}
      </SectionHeading>
      <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Tile label="Opened checkout" value={funnel.opened} note={`${funnel.customers} ${funnel.customers === 1 ? "customer" : "customers"}`} />
        <Tile label="Ordered" value={funnel.ordered} note={`${percent(funnel.ordered, funnel.opened)} of those who opened it`} />
        <Tile label="Left at payment" value={funnel.atPayment} note="Started paying online, never paid" />
        <Tile
          label="Left before ordering"
          value={funnel.beforePlacing}
          note={funnel.stillThere > 0 ? `${funnel.stillThere} still at checkout now` : "Didn't place the order"}
        />
      </ul>
      <p className="text-sm text-muted-foreground">
        Carts left at checkout came to <span className="font-bold text-foreground">{formatRupees(funnel.leftValue)}</span>. From the orders
        themselves, {funnel.unpaidOrders} online {funnel.unpaidOrders === 1 ? "order was" : "orders were"} started and never paid in this period
        {funnel.unpaidOrders > 0 && ` (${formatRupees(funnel.unpaidValue)})`}.
      </p>
      <Card id="left-list" title={`Who left (${left.total})`}>
        {left.rows.length === 0 ? (
          <Empty>Nobody has left at checkout in the last {period} days.</Empty>
        ) : (
          <>
            {/* relative: so the hidden labels inside are clipped too, rather than widening the page on phones */}
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[48rem] text-left">
                <caption className="sr-only">Customers who opened checkout and didn&apos;t order, latest first</caption>
                <thead className="border-b text-xs tracking-wider text-muted-foreground uppercase">
                  <tr>
                    <th scope="col" className={th}>
                      Customer
                    </th>
                    <th scope="col" className={th}>
                      Left at
                    </th>
                    <th scope="col" className={`${th} text-right`}>
                      Cart
                    </th>
                    <th scope="col" className={th}>
                      Last there
                    </th>
                    <th scope="col" className={th}>
                      Came back?
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y text-sm">
                  {left.rows.map((row) => (
                    <tr key={row.id}>
                      <CustomerCell customer={row.customer} />
                      <td className="px-4 py-3 align-top">
                        {row.step === "payment" ? (
                          <>
                            <span className="block font-bold">Payment</span>
                            {row.unpaidOrder && <span className="block text-muted-foreground">Unpaid order {row.unpaidOrder}</span>}
                          </>
                        ) : (
                          <span className="block font-bold">Before ordering</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right align-top whitespace-nowrap">
                        <span className="block font-bold">{formatRupees(row.total)}</span>
                        <span className="block text-muted-foreground">
                          {row.pieces} {row.pieces === 1 ? "piece" : "pieces"}
                        </span>
                      </td>
                      <td className="px-4 py-3 align-top whitespace-nowrap">{formatDateTime(row.lastSeenAt)}</td>
                      <td className="px-4 py-3 align-top">
                        {row.cameBack ? (
                          <>
                            <Link href={`/v1/admin/orders/${row.cameBack.number}`} className="block font-bold text-brand hover:underline">
                              Ordered {row.cameBack.number}
                            </Link>
                            <span className="block text-muted-foreground">{formatDate(row.cameBack.at)}</span>
                          </>
                        ) : (
                          <span className="text-muted-foreground">Not yet</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pages params={params} param="left" page={page} total={left.total} label="Pages of customers who left at checkout" />
          </>
        )}
      </Card>
    </section>
  );
}

async function CartsSection({ params }: { params: Params }) {
  const page = readPage(params.carts);
  const carts = await orNull(() => abandonedCarts(page));
  if (!carts) return <Unavailable what="Carts" />;
  return (
    <section aria-labelledby="carts" className="flex flex-col gap-4">
      <SectionHeading id="carts" icon={ShoppingCart} title="Carts not ordered">
        Signed-in customers with items still in their cart. Items leave the cart once they&apos;re ordered, so none of these were. Guests&apos; carts
        are kept in their own browser, so they can&apos;t be listed.
      </SectionHeading>
      <Card
        id="carts-list"
        title={`${carts.total} ${carts.total === 1 ? "cart" : "carts"}, ${carts.pieces} ${carts.pieces === 1 ? "piece" : "pieces"}`}
      >
        {carts.rows.length === 0 ? (
          <Empty>No signed-in customer has anything in their cart right now.</Empty>
        ) : (
          <>
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[60rem] text-left">
                <caption className="sr-only">Customers&apos; carts with items not ordered, latest change first</caption>
                <thead className="border-b text-xs tracking-wider text-muted-foreground uppercase">
                  <tr>
                    <th scope="col" className={th}>
                      Customer
                    </th>
                    <th scope="col" className={th}>
                      In the cart
                    </th>
                    <th scope="col" className={`${th} text-right`}>
                      Total
                    </th>
                    <th scope="col" className={th}>
                      Last changed
                    </th>
                    <th scope="col" className={th}>
                      Checkout · orders
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y text-sm">
                  {carts.rows.map((row) => (
                    <tr key={row.customer.id}>
                      <CustomerCell customer={row.customer} />
                      <td className="max-w-96 px-4 py-3 align-top">
                        <ul className="space-y-2">
                          {row.items.map((item) => (
                            <li key={item.key} className="flex items-center gap-2">
                              <ProductThumb images={item.image ? [item.image] : []} className="w-8" />
                              <span className="min-w-0">
                                <span className="block truncate font-bold">{item.name}</span>
                                <span className="block text-muted-foreground">
                                  Size {item.size} · Qty {item.quantity} · {formatRupees(item.price * item.quantity)}
                                  {item.printed && " · Custom print"}
                                </span>
                              </span>
                            </li>
                          ))}
                          {row.unavailable.map((item) => (
                            <li key={item.key} className="text-muted-foreground">
                              <span className="font-bold">{item.name}</span>, size {item.size}: {item.reason}
                            </li>
                          ))}
                        </ul>
                      </td>
                      <td className="px-4 py-3 text-right align-top whitespace-nowrap">
                        <span className="block font-bold">{row.items.length > 0 ? formatRupees(row.total) : "–"}</span>
                        <span className="block text-muted-foreground">
                          {row.count} {row.count === 1 ? "piece" : "pieces"}
                        </span>
                      </td>
                      <td className="px-4 py-3 align-top whitespace-nowrap">
                        {formatDateTime(row.updatedAt)}
                        {row.activeNow && <span className="block font-bold text-brand">Active now</span>}
                      </td>
                      <td className="px-4 py-3 align-top">
                        <span className="block">
                          {row.reachedCheckoutAt ? `Opened checkout ${formatDate(row.reachedCheckoutAt)}` : "Never opened checkout"}
                        </span>
                        <span className="block text-muted-foreground">
                          {row.lastOrder ? (
                            <>
                              {row.lastOrder.count} {row.lastOrder.count === 1 ? "order" : "orders"}, last{" "}
                              <Link href={`/v1/admin/orders/${row.lastOrder.number}`} className="text-brand hover:underline">
                                {row.lastOrder.number}
                              </Link>
                            </>
                          ) : (
                            "Never ordered"
                          )}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pages params={params} param="carts" page={page} total={carts.total} label="Pages of carts" />
          </>
        )}
      </Card>
    </section>
  );
}

async function RestockSection() {
  const demand = await orNull(() => restockDemand());
  if (!demand) return <Unavailable what="Restock requests" />;
  return (
    <section aria-labelledby="restock" className="flex flex-col gap-4">
      <SectionHeading id="restock" icon={Bell} title="Waiting for a restock">
        Customers who asked to be emailed when a sold-out size is back. Restocking it in Products, or a cancelled order giving pieces back, emails
        them once. {demand.emailedLately} emailed in the last 30 days.
      </SectionHeading>
      <Card
        id="restock-list"
        title={`${demand.requests} ${demand.requests === 1 ? "request" : "requests"} from ${demand.customers} ${demand.customers === 1 ? "customer" : "customers"}`}
      >
        {demand.rows.length === 0 ? (
          <Empty>Nobody is waiting for a sold-out size.</Empty>
        ) : (
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[40rem] text-left">
              <caption className="sr-only">The sold-out sizes customers are waiting for, most wanted first</caption>
              <thead className="border-b text-xs tracking-wider text-muted-foreground uppercase">
                <tr>
                  <th scope="col" className={th}>
                    Product
                  </th>
                  <th scope="col" className={th}>
                    Size
                  </th>
                  <th scope="col" className={`${th} text-right`}>
                    Waiting
                  </th>
                  <th scope="col" className={th}>
                    Since
                  </th>
                  <th scope="col" className={th}>
                    Stock now
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y text-sm">
                {demand.rows.map((row) => (
                  <tr key={`${row.productId}:${row.size}`}>
                    <td className="max-w-80 px-4 py-3">
                      <Link
                        href={`/v1/admin/products/${row.productId}`}
                        className="flex items-center gap-3 font-bold hover:text-brand hover:underline"
                      >
                        <ProductThumb images={row.image ? [row.image] : []} className="w-8" />
                        <span className="min-w-0 truncate">{row.name}</span>
                      </Link>
                      {!row.visible && <span className="mt-1 block text-xs text-muted-foreground">Hidden from the shop</span>}
                    </td>
                    <td className="px-4 py-3 font-bold">{row.size}</td>
                    <td className="px-4 py-3 text-right font-bold">{row.waiting}</td>
                    <td className="px-4 py-3 whitespace-nowrap">{formatDate(row.since)}</td>
                    <td className="px-4 py-3">
                      {row.left === null || row.left > 0 ? (
                        <span className="text-muted-foreground">
                          {row.left === null ? "Not counted" : `${row.left} left`}: emails go out when it&apos;s next saved
                        </span>
                      ) : (
                        <span className="font-bold">Sold out</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </section>
  );
}

function PeriodPicker({ params, period }: { params: Params; period: InsightPeriod }) {
  return (
    <nav aria-label="Period" className="flex flex-wrap gap-2">
      {INSIGHT_PERIODS.map((days) => (
        <Link
          key={days}
          href={hrefWith(params, { period: days, left: null })}
          aria-current={days === period ? "page" : undefined}
          scroll={false}
          className="rounded-full border px-4 py-1.5 text-sm font-bold text-brand hover:border-primary aria-[current=page]:border-primary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
        >
          Last {days} days
        </Link>
      ))}
    </nav>
  );
}

async function Insights({ searchParams }: { searchParams: Promise<Params> }) {
  const admin = await loadAdmin("insights", "/v1/admin/insights");
  if (!admin) return <AdminUnavailable />;
  const params = await searchParams;
  const period = readPeriod(params.period);
  return (
    <div className="flex flex-col gap-10">
      <PeriodPicker params={params} period={period} />
      <Suspense fallback={<SectionSkeleton />}>
        <CheckoutSection params={params} period={period} />
      </Suspense>
      <Suspense fallback={<SectionSkeleton />}>
        <CartsSection params={params} />
      </Suspense>
      <Suspense fallback={<SectionSkeleton />}>
        <RestockSection />
      </Suspense>
    </div>
  );
}

function InsightsSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-10">
      <Skeleton className="h-9 w-80 rounded-full" />
      <SectionSkeleton />
    </div>
  );
}

export default function AdminInsightsPage({ searchParams }: PageProps<"/v1/admin/insights">) {
  return (
    <>
      <PageHeading
        title="Insights"
        description="Who reached checkout and left, carts that weren't ordered, and the sold-out sizes customers are waiting for."
      />
      <div className="mt-8">
        <Suspense fallback={<InsightsSkeleton />}>
          <Insights searchParams={searchParams} />
        </Suspense>
      </div>
    </>
  );
}
