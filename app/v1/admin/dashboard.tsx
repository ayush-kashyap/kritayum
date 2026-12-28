import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, CircleAlert, CircleCheck, ListTree, Plus, Store, TrendingDown, TrendingUp, Users } from "lucide-react";
import { OrderStatusBadge } from "@/app/(shop)/account/orders/order-ui";
import { Skeleton } from "@/app/(shop)/account/account-ui";
import { primaryButtonClass } from "@/app/components/forms/styles";
import { couponTotals } from "@/app/lib/admin-coupons";
import {
  emptyStoreDetails,
  latestEmail,
  menuSummary,
  ordersDashboard,
  stockAlerts,
  teamSummary,
  topCoupons,
  type SalesDay,
} from "@/app/lib/admin-dashboard";
import { audienceCounts } from "@/app/lib/admin-emails";
import { adminProductPath } from "@/app/lib/admin-links";
import { adminProductCounts, latestAdminProducts } from "@/app/lib/admin-products";
import { formatRupees } from "@/app/lib/cart-rules";
import { isDatabaseUnavailable } from "@/app/lib/db";
import { PAYMENT_METHOD_NAMES } from "@/app/lib/order-rules";
import { canUse, type StaffRole } from "@/app/lib/staff-roles";
import { formatDate, formatDateTime, PriceText, ProductThumb, StatusBadge } from "./admin-ui";

// The overview's sections, one per part of the panel. Each one checks the role again and reads only
// its own part's data, so a section never shows, or even fetches, what the role doesn't include.

// Reads, or null while the database is down
async function attempt<T>(read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch (error) {
    if (isDatabaseUnavailable(error)) return null;
    throw error;
  }
}

const count = (value: number) => value.toLocaleString("en-IN");
const plural = (value: number, one: string, many: string) => `${count(value)} ${value === 1 ? one : many}`;
const compact = new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 });
const compactRupees = (amount: number) => `₹${compact.format(amount)}`;

const linkClass = "flex shrink-0 items-center gap-1 text-sm font-bold text-brand hover:underline";
const rowLinkClass = "hover:bg-primary/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring";

function SectionHeading({ id, title, action }: { id: string; title: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 id={id} className="text-xl font-bold text-brand">
        {title}
      </h2>
      {action}
    </div>
  );
}

function SeeAll({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={linkClass}>
      {children}
      <ArrowRight className="size-4" aria-hidden="true" />
    </Link>
  );
}

// A headline number: what it is, the number, and a line under it
export function Tile({ label, value, note, href }: { label: string; value: ReactNode; note?: ReactNode; href?: string }) {
  const body = (
    <>
      <span className="block text-sm text-muted-foreground">{label}</span>
      <span className="mt-1 block truncate text-2xl font-bold text-brand sm:text-3xl">{value}</span>
      {note && <span className="mt-1 block text-sm text-muted-foreground">{note}</span>}
    </>
  );
  const box = "block h-full rounded-2xl border bg-card p-5";
  return (
    <li>
      {href ? (
        <Link href={href} className={`${box} hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring`}>
          {body}
        </Link>
      ) : (
        <div className={box}>{body}</div>
      )}
    </li>
  );
}

export function Card({
  id,
  title,
  action,
  children,
  className = "",
}: {
  id: string;
  title: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section aria-labelledby={id} className={`flex flex-col rounded-2xl border bg-card ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b px-5 py-3">
        <h3 id={id} className="font-bold text-brand">
          {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="px-5 py-6 text-sm text-muted-foreground">{children}</p>;
}

export function Unavailable({ what }: { what: string }) {
  return (
    <p role="status" className="rounded-2xl border border-dashed p-5 text-sm text-muted-foreground">
      {what} can&apos;t load right now. Try again in a few minutes.
    </p>
  );
}

export function SectionSkeleton() {
  return (
    <div aria-hidden="true">
      <Skeleton className="h-7 w-48" />
      <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-28 rounded-2xl" />
        ))}
      </div>
      <Skeleton className="mt-4 h-64 rounded-2xl" />
    </div>
  );
}

// ---- Orders

// How the last 30 days compare with the 30 before
function trendText(now: number, before: number) {
  if (before === 0) return now > 0 ? "No sales in the 30 days before" : "No sales yet";
  const change = Math.round(((now - before) / before) * 100);
  if (change === 0) return "Same as the 30 days before";
  const Icon = change > 0 ? TrendingUp : TrendingDown;
  return (
    <span className="inline-flex items-center gap-1">
      <Icon className="size-4" aria-hidden="true" />
      {change > 0 ? "Up" : "Down"} {Math.abs(change)}% on the 30 days before
    </span>
  );
}

// 1, 2, 2.5 or 5 times a power of ten, at or above value, for the chart's top line
function niceMax(value: number) {
  if (value <= 0) return 0;
  const power = 10 ** Math.floor(Math.log10(value));
  return ([1, 2, 2.5, 5, 10].find((step) => step * power >= value) ?? 10) * power;
}

const shortDay = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const longDay = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const dayOf = (date: string) => new Date(`${date}T00:00:00Z`);

// Sales per day as columns. Each column shows its day, sales and orders on hover or keyboard focus;
// the table under it has the same numbers.
function SalesChart({ days, payments }: { days: SalesDay[]; payments: { cod: number; online: number } }) {
  const total = days.reduce((sum, day) => sum + day.revenue, 0);
  const orders = days.reduce((sum, day) => sum + day.orders, 0);
  const max = niceMax(Math.max(...days.map((day) => day.revenue)));
  const paid = payments.cod + payments.online;
  const last = days.length - 1;

  return (
    <Card
      id="sales-chart"
      title={`Sales, last ${days.length} days`}
      className="lg:col-span-2"
      action={
        <p className="text-sm text-muted-foreground">
          {formatRupees(total)} · {plural(orders, "order", "orders")}
        </p>
      }
    >
      <div className="flex-1 px-5 pt-5 pb-4">
        {total === 0 ? (
          <p className="flex h-44 items-center justify-center rounded-xl border border-dashed text-sm text-muted-foreground">
            No sales in the last {days.length} days
          </p>
        ) : (
          <div className="flex gap-2">
            <div aria-hidden="true" className="flex h-44 w-11 shrink-0 flex-col justify-between text-right text-xs text-muted-foreground">
              <span className="-translate-y-1/2">{compactRupees(max)}</span>
              <span>{compactRupees(max / 2)}</span>
              <span className="translate-y-1/2">₹0</span>
            </div>
            <div className="relative min-w-0 flex-1">
              <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 flex h-44 flex-col justify-between">
                <span className="border-t border-dashed border-border" />
                <span className="border-t border-dashed border-border" />
                <span className="border-t border-border" />
              </div>
              <ol aria-label="Sales by day" className="relative flex h-44 items-end gap-0.5">
                {days.map((day, index) => {
                  const height = (day.revenue / max) * 100;
                  const ordersText = plural(day.orders, "order", "orders");
                  // The tooltip stays inside the card at either end
                  const align = index < 3 ? "left-0" : index > last - 3 ? "right-0" : "left-1/2 -translate-x-1/2";
                  return (
                    <li
                      key={day.date}
                      tabIndex={0}
                      aria-label={`${longDay.format(dayOf(day.date))}: ${formatRupees(day.revenue)} from ${ordersText}`}
                      className="group relative flex h-full flex-1 items-end rounded-sm outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      {day.revenue > 0 && (
                        <span
                          className="block w-full rounded-t-[4px] bg-primary group-hover:opacity-75 group-focus-visible:opacity-75"
                          style={{ height: `${height}%` }}
                        />
                      )}
                      <span
                        aria-hidden="true"
                        className={`pointer-events-none absolute z-10 hidden w-max rounded-lg border bg-card px-2.5 py-1.5 text-xs shadow-lg group-hover:block group-focus-visible:block ${align}`}
                        style={{ bottom: `calc(${height}% + 6px)` }}
                      >
                        <span className="block font-bold text-brand">{longDay.format(dayOf(day.date))}</span>
                        {formatRupees(day.revenue)} · {ordersText}
                      </span>
                    </li>
                  );
                })}
              </ol>
              <div aria-hidden="true" className="mt-1.5 flex text-xs text-muted-foreground">
                {days.map((day, index) => (
                  <span
                    key={day.date}
                    className={`flex-1 whitespace-nowrap ${index === 0 ? "text-left" : index === last ? "text-right" : "text-center"}`}
                  >
                    {index === 0 || index === last || index === Math.floor(last / 2) ? shortDay.format(dayOf(day.date)) : ""}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}
        {paid > 0 && (
          <p className="mt-4 text-sm text-muted-foreground">
            Payments, last 30 days: {PAYMENT_METHOD_NAMES.cod} {Math.round((payments.cod / paid) * 100)}% · {PAYMENT_METHOD_NAMES.online}{" "}
            {Math.round((payments.online / paid) * 100)}%
          </p>
        )}
        {total > 0 && (
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer font-bold text-brand">Show as a table</summary>
            <div className="relative mt-2 max-h-72 overflow-auto rounded-xl border">
              <table className="w-full text-left">
                <caption className="sr-only">Sales by day, last {days.length} days, newest first</caption>
                <thead className="border-b text-xs tracking-wider text-muted-foreground uppercase">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-bold">
                      Day
                    </th>
                    <th scope="col" className="px-3 py-2 text-right font-bold">
                      Orders
                    </th>
                    <th scope="col" className="px-3 py-2 text-right font-bold">
                      Sales
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {days.toReversed().map((day) => (
                    <tr key={day.date}>
                      <th scope="row" className="px-3 py-1.5 font-normal">
                        {longDay.format(dayOf(day.date))}
                      </th>
                      <td className="px-3 py-1.5 text-right">{count(day.orders)}</td>
                      <td className="px-3 py-1.5 text-right">{formatRupees(day.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}
      </div>
    </Card>
  );
}

export async function OrdersSection({ role }: { role: StaffRole }) {
  if (!canUse(role, "orders")) return null;
  const data = await attempt(ordersDashboard);
  if (!data) return <Unavailable what="Sales and orders" />;
  const { counts, chart, today, week, month, previousMonth, payments, customers, bestSellers, latest } = data;
  const average = month.orders > 0 ? Math.round(month.revenue / month.orders) : 0;
  // Product names link to their page only for roles that can open it
  const canOpenProducts = canUse(role, "products");
  const attention = [
    { label: "To pack", value: counts.placed, href: "/v1/admin/orders?status=placed" },
    { label: "To ship", value: counts.packed, href: "/v1/admin/orders?status=packed" },
    { label: "Shipped", value: counts.shipped, href: "/v1/admin/orders?status=shipped" },
    { label: "Out for delivery", value: counts["out-for-delivery"], href: "/v1/admin/orders?status=out-for-delivery" },
    { label: "Return requests", value: counts.requests, href: "/v1/admin/orders?status=requests" },
    { label: "Refunds due", value: counts.refunds, href: "/v1/admin/orders?status=refunds" },
  ];

  return (
    <section aria-labelledby="dash-orders">
      <SectionHeading id="dash-orders" title="Sales and orders" action={<SeeAll href="/v1/admin/orders">All orders</SeeAll>} />
      <ul className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Tile label="Today" value={formatRupees(today.revenue)} note={plural(today.orders, "order", "orders")} />
        <Tile label="Last 7 days" value={formatRupees(week.revenue)} note={plural(week.orders, "order", "orders")} />
        <Tile label="Last 30 days" value={formatRupees(month.revenue)} note={trendText(month.revenue, previousMonth.revenue)} />
        <Tile label="Average order, 30 days" value={formatRupees(average)} note={plural(customers, "customer", "customers")} />
      </ul>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <SalesChart days={chart} payments={payments} />
        <Card id="needs-attention" title="Needs attention">
          <ul className="divide-y">
            {attention.map((item) => (
              <li key={item.label}>
                <Link href={item.href} className={`flex items-center gap-3 px-5 py-2.5 ${rowLinkClass}`}>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold">{item.label}</span>
                  </span>
                  <span
                    className={`min-w-9 rounded-full px-2.5 py-0.5 text-center text-sm font-bold ${
                      item.value > 0 ? "bg-primary text-primary-foreground" : "bg-primary/10 text-muted-foreground"
                    }`}
                  >
                    {count(item.value)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card id="latest-orders" title="Latest orders" action={<SeeAll href="/v1/admin/orders">See all</SeeAll>}>
          {latest.length === 0 ? (
            <Empty>No orders yet.</Empty>
          ) : (
            <ul className="divide-y">
              {latest.map((order) => (
                <li key={order.number}>
                  <Link href={`/v1/admin/orders/${order.number}`} className={`flex items-center gap-3 px-5 py-3 ${rowLinkClass}`}>
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold text-brand">{order.number}</span>
                      <span className="block truncate text-sm text-muted-foreground">
                        {order.name} · {formatDateTime(order.placedAt)}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      <span className="text-sm font-bold">{formatRupees(order.total)}</span>
                      <OrderStatusBadge status={order.status} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card id="best-sellers" title="Best sellers, last 30 days">
          {bestSellers.length === 0 ? (
            <Empty>No sales yet.</Empty>
          ) : (
            <ol className="space-y-4 px-5 py-4">
              {bestSellers.map((product, index) => (
                <li key={product.id}>
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate font-bold">
                      {index + 1}.{" "}
                      {canOpenProducts ? (
                        <Link href={adminProductPath(product.id)} className="hover:underline">
                          {product.name}
                        </Link>
                      ) : (
                        product.name
                      )}
                    </span>
                    <span className="shrink-0 text-muted-foreground">{plural(product.units, "piece", "pieces")}</span>
                  </div>
                  <div aria-hidden="true" className="mt-1.5 h-2 rounded-full bg-primary/10">
                    <div className="h-2 rounded-full bg-primary" style={{ width: `${(product.units / bestSellers[0].units) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
    </section>
  );
}

// ---- Products

const LATEST_PRODUCTS = 5;

export async function ProductsSection({ role }: { role: StaffRole }) {
  if (!canUse(role, "products")) return null;
  const data = await attempt(() => Promise.all([adminProductCounts(), latestAdminProducts(LATEST_PRODUCTS), stockAlerts()]));
  if (!data) return <Unavailable what="Products" />;
  const [counts, latest, stock] = data;

  return (
    <section aria-labelledby="dash-products">
      <SectionHeading
        id="dash-products"
        title="Products"
        action={
          <Link href="/v1/admin/products/new" className={`${primaryButtonClass} h-10 px-4 text-sm`}>
            <Plus className="size-4" aria-hidden="true" />
            Add product
          </Link>
        }
      />
      <ul className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Tile label="In the shop" value={count(counts.visible)} href="/v1/admin/products?status=visible" />
        <Tile label="Hidden" value={count(counts.hidden)} href="/v1/admin/products?status=hidden" />
        <Tile label="With a discount" value={count(counts.onSale)} href="/v1/admin/products?status=on-sale" />
        <Tile
          label="Stock to watch"
          value={count(stock.low)}
          note={stock.out > 0 ? `${plural(stock.out, "size", "sizes")} sold out` : plural(stock.low, "size low", "sizes low")}
        />
      </ul>

      {counts.total === 0 ? (
        <section aria-labelledby="no-products" className="mt-4 rounded-2xl border border-dashed p-6 sm:p-8">
          <h3 id="no-products" className="text-lg font-bold text-brand">
            No products yet
          </h3>
          <p className="mt-2 max-w-prose text-muted-foreground">The home page shows sample products until you add one.</p>
          <Link href="/v1/admin/products/new" className={`${primaryButtonClass} mt-5 inline-flex`}>
            <Plus className="size-5" aria-hidden="true" />
            Add your first product
          </Link>
        </section>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card id="stock-alerts" title="Running low">
            {stock.alerts.length === 0 ? (
              <Empty>Nothing is running low.</Empty>
            ) : (
              <ul className="divide-y">
                {stock.alerts.map((alert) => (
                  <li key={`${alert.id}-${alert.size}`}>
                    <Link href={adminProductPath(alert.id)} className={`flex items-center gap-3 px-5 py-3 ${rowLinkClass}`}>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-bold">{alert.name}</span>
                        <span className="block text-sm text-muted-foreground">Size {alert.size}</span>
                      </span>
                      {alert.quantity <= 0 ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-destructive/10 px-2.5 py-0.5 text-xs font-bold text-destructive">
                          <CircleAlert className="size-3.5" aria-hidden="true" />
                          Sold out
                        </span>
                      ) : (
                        <span className="shrink-0 text-sm font-bold">{alert.quantity} left</span>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {stock.low > stock.alerts.length && (
              <p className="border-t px-5 py-3 text-sm text-muted-foreground">
                And {plural(stock.low - stock.alerts.length, "more size", "more sizes")}.
              </p>
            )}
          </Card>

          <Card id="latest-products" title="Latest products" action={<SeeAll href="/v1/admin/products">See all</SeeAll>}>
            <ul className="divide-y">
              {latest.map((product) => (
                <li key={product.id}>
                  <Link href={adminProductPath(product.id)} className={`flex items-center gap-4 px-5 py-3 ${rowLinkClass}`}>
                    <ProductThumb images={product.images} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold">{product.name}</span>
                      <span className="block text-sm text-muted-foreground">Added {formatDate(product.createdAt)}</span>
                    </span>
                    <span className="hidden text-sm sm:block">
                      <PriceText price={product.price} mrp={product.mrp} />
                    </span>
                    <StatusBadge visible={product.visible} />
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}
    </section>
  );
}

// ---- Coupons and emails

export async function CouponsSection({ role }: { role: StaffRole }) {
  if (!canUse(role, "coupons")) return null;
  const data = await attempt(() => Promise.all([couponTotals(), topCoupons()]));
  if (!data) return <Unavailable what="Coupons" />;
  const [totals, top] = data;

  return (
    <section aria-labelledby="dash-coupons">
      <SectionHeading id="dash-coupons" title="Coupons" action={<SeeAll href="/v1/admin/coupons">All coupons</SeeAll>} />
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ul className="grid grid-cols-2 gap-3 sm:gap-4">
          <Tile label="Running now" value={count(totals.running)} href="/v1/admin/coupons?status=active" />
          <Tile label="Orders with a coupon" value={count(totals.uses)} note={`${formatRupees(totals.discountGiven)} off in total`} />
        </ul>
        <Card id="top-coupons" title="Most used, last 30 days">
          {top.length === 0 ? (
            <Empty>No coupons used.</Empty>
          ) : (
            <ul className="divide-y">
              {top.map((coupon) => (
                <li key={coupon.code} className="flex items-center gap-3 px-5 py-3 text-sm">
                  <span className="min-w-0 flex-1 truncate font-mono font-bold tracking-wider text-brand">{coupon.code}</span>
                  <span className="shrink-0">{plural(coupon.uses, "order", "orders")}</span>
                  <span className="w-24 shrink-0 text-right text-muted-foreground">−{formatRupees(coupon.discount)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </section>
  );
}

export async function EmailsSection({ role }: { role: StaffRole }) {
  if (!canUse(role, "emails")) return null;
  const data = await attempt(() => Promise.all([audienceCounts(), latestEmail()]));
  if (!data) return <Unavailable what="Emails" />;
  const [audience, latest] = data;

  return (
    <section aria-labelledby="dash-emails">
      <SectionHeading id="dash-emails" title="Emails" action={<SeeAll href="/v1/admin/emails/new">Write an email</SeeAll>} />
      <ul className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Tile label="Customers" value={count(audience.customers)} note="With an account" />
        <Tile label="Get your emails" value={count(audience.customers - audience.unsubscribedCustomers)} />
        <li className="col-span-2">
          {latest ? (
            <Link
              href={`/v1/admin/emails/${latest.id}`}
              className="block h-full rounded-2xl border bg-card p-5 hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <span className="block text-sm text-muted-foreground">Latest email</span>
              <span className="mt-1 block truncate text-lg font-bold text-brand">{latest.subject}</span>
              <span className="mt-1 block text-sm text-muted-foreground">
                {formatDateTime(latest.sentAt)} · sent to {count(latest.sent)} of {plural(latest.total, "person", "people")}
              </span>
            </Link>
          ) : (
            <div className="h-full rounded-2xl border border-dashed p-5">
              <span className="block text-sm text-muted-foreground">Latest email</span>
              <span className="mt-1 block font-bold text-brand">None sent yet</span>
            </div>
          )}
        </li>
      </ul>
    </section>
  );
}

// ---- Team, menu and store details

function SmallCard({
  href,
  icon: Icon,
  title,
  value,
  note,
  alert = false,
}: {
  href: string;
  icon: typeof Users;
  title: string;
  value: string;
  note: string;
  alert?: boolean;
}) {
  return (
    <li>
      <Link
        href={href}
        className="flex h-full items-start gap-4 rounded-2xl border bg-card p-5 hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-brand">
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <span className="min-w-0">
          <span className="block text-sm text-muted-foreground">{title}</span>
          <span className="mt-0.5 block font-bold text-brand">{value}</span>
          <span className={`mt-0.5 flex items-center gap-1 text-sm ${alert ? "text-destructive" : "text-muted-foreground"}`}>
            {alert ? <CircleAlert className="size-4 shrink-0" aria-hidden="true" /> : null}
            {note}
          </span>
        </span>
      </Link>
    </li>
  );
}

// A warning at the top of the overview while details to fill in before launch are empty, for roles
// with Settings, who can fill them in
export async function LaunchWarning({ role }: { role: StaffRole }) {
  if (!canUse(role, "settings")) return null;
  const store = await attempt(emptyStoreDetails);
  if (!store || store.launch === 0) return null;
  return (
    <Link
      href="/v1/admin/settings"
      className="flex items-center gap-2 rounded-xl bg-destructive/10 px-4 py-3 text-sm font-bold text-destructive hover:bg-destructive/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
      Add your legal details before launch.
      <ArrowRight className="ml-auto size-4 shrink-0" aria-hidden="true" />
    </Link>
  );
}

// Whether the role gets any of the small cards
export const hasShopCards = (role: StaffRole) => canUse(role, "team") || canUse(role, "menu") || canUse(role, "settings");

export async function ShopCards({ role }: { role: StaffRole }) {
  if (!hasShopCards(role)) return null;
  const data = await attempt(() =>
    Promise.all([
      canUse(role, "team") ? teamSummary() : null,
      canUse(role, "menu") ? menuSummary() : null,
      canUse(role, "settings") ? emptyStoreDetails() : null,
    ]),
  );
  if (!data) return <Unavailable what="The team, menu and store details" />;
  const [team, menu, store] = data;

  return (
    <section aria-labelledby="dash-shop">
      <SectionHeading id="dash-shop" title="Shop setup" />
      <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
        {team && (
          <SmallCard
            href="/v1/admin/team"
            icon={Users}
            title="Team"
            value={plural(team.people, "person", "people")}
            note={team.waiting > 0 ? `${count(team.waiting)} can't open the panel yet` : "Everyone can sign in"}
          />
        )}
        {menu && (
          <SmallCard
            href="/v1/admin/menu"
            icon={ListTree}
            title="Menu"
            value={menu.total === 0 ? "The built-in menu" : plural(menu.total, "category", "categories")}
            note={menu.total === 0 ? "Save it to start editing" : menu.hidden > 0 ? `${count(menu.hidden)} hidden` : "All showing"}
          />
        )}
        {store && (
          <SmallCard
            href="/v1/admin/settings"
            icon={store.empty > 0 ? Store : CircleCheck}
            title="Store details"
            value={store.empty > 0 ? `${store.empty} of ${store.of} empty` : "All filled in"}
            note={store.empty > 0 ? "Receipts and policies need them" : "Receipts and policies are complete"}
            alert={store.empty > 0}
          />
        )}
      </ul>
    </section>
  );
}
