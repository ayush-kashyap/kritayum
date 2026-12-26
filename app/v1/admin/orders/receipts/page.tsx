import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Loading, Skeleton } from "@/app/(shop)/account/account-ui";
import { loadAdmin } from "@/app/lib/admin";
import { isDatabaseUnavailable } from "@/app/lib/db";
import { findReceiptOrders, isReceiptStatus, MAX_RECEIPTS, readReceiptNumbers, type ReceiptPaper, type ReceiptStatus } from "@/app/lib/receipts";
import { ORDER_STATUS_NAMES } from "@/app/lib/order-rules";
import { canUse } from "@/app/lib/staff-roles";
import { AdminUnavailable, BackLink } from "../../admin-ui";
import PrintButton from "./print-button";
import { DeliveryReceipt, ParcelLabel } from "./receipt";

export const metadata: Metadata = { title: "Delivery receipts" };

type Choice = { numbers: string[]; status: ReceiptStatus | null; paper: ReceiptPaper };

function receiptsHref({ numbers, status, paper }: Choice) {
  const query = new URLSearchParams();
  if (numbers.length > 0) query.set("numbers", numbers.join(","));
  else if (status) query.set("status", status);
  if (paper !== "a4") query.set("paper", paper);
  return `/v1/admin/orders/receipts?${query}`;
}

// Where "back" goes: the one order printed, or the list it was printed from
function backHref({ numbers, status }: Choice) {
  if (numbers.length === 1) return { href: `/v1/admin/orders/${numbers[0]}`, label: `Order ${numbers[0]}` };
  return { href: status ? `/v1/admin/orders?status=${status}` : "/v1/admin/orders", label: "All orders" };
}

// The site's address as people type it, for the receipt's footer: SITE_URL without https:// and www.
function siteName() {
  const configured = process.env.SITE_URL?.trim();
  if (!configured) return null;
  try {
    return new URL(configured).host.replace(/^www\./, "");
  } catch {
    return null;
  }
}

const PAGE_RULES: Record<ReceiptPaper, string> = {
  // The browser's own margins, left at their default, fit an A4 sheet
  a4: "@page { size: A4; margin: 10mm; }",
  // A 4 × 6 inch sticker, as label printers take; the label keeps its own small margin
  label: "@page { size: 4in 6in; margin: 0; }",
};

async function Receipts({ searchParams }: { searchParams: PageProps<"/v1/admin/orders/receipts">["searchParams"] }) {
  const params = await searchParams;
  const numbers = readReceiptNumbers(params.numbers);
  const status = numbers.length === 0 && isReceiptStatus(params.status) ? params.status : null;
  const choice: Choice = { numbers, status, paper: params.paper === "label" ? "label" : "a4" };
  const back = backHref(choice);
  const admin = await loadAdmin("orders", receiptsHref(choice));
  if (!admin) return <AdminUnavailable />;

  if (numbers.length === 0 && !status) {
    return (
      <>
        <BackLink href="/v1/admin/orders">All orders</BackLink>
        <div className="mt-6 rounded-2xl border border-dashed p-8 text-center">
          <p className="font-bold text-brand">No orders chosen to print</p>
          <p className="mt-1 text-muted-foreground">
            Open an order and choose Print receipt, or print every order waiting to be packed from the list.
          </p>
        </div>
      </>
    );
  }

  let found: Awaited<ReturnType<typeof findReceiptOrders>>;
  try {
    found = await findReceiptOrders(numbers.length > 0 ? { numbers } : { status: status! });
  } catch (error) {
    if (isDatabaseUnavailable(error)) return <AdminUnavailable />;
    throw error;
  }
  const { orders, more, shop } = found;
  const site = siteName();
  const missing = numbers.length - orders.length;
  const what = status ? `${ORDER_STATUS_NAMES[status]} orders` : orders.length === 1 ? `order ${orders[0].number}` : "the chosen orders";

  return (
    <>
      <style>{PAGE_RULES[choice.paper]}</style>
      <div className="print:hidden">
        <BackLink href={back.href}>{back.label}</BackLink>
        <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-brand">{orders.length === 1 ? "Delivery receipt" : `${orders.length} delivery receipts`}</h1>
            <p className="mt-1 text-muted-foreground">
              For {what}. Each prints on its own page
              {choice.paper === "a4" ? ": the label on top, to cut off and stick on the parcel, and the receipt to go inside." : "."}
            </p>
          </div>
          {orders.length > 0 && <PrintButton label={orders.length === 1 ? "Print" : `Print ${orders.length}`} />}
        </div>

        <nav aria-label="Paper" className="mt-5 flex flex-wrap gap-2">
          {(
            [
              ["a4", "A4: label and receipt"],
              ["label", "4 × 6 inch label only"],
            ] as const
          ).map(([paper, label]) => {
            const current = paper === choice.paper;
            return (
              <Link
                key={paper}
                href={receiptsHref({ ...choice, paper })}
                replace
                aria-current={current ? "page" : undefined}
                className={`rounded-full border px-4 py-1.5 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
                  current ? "border-primary bg-primary text-primary-foreground" : "border-primary/40 text-brand hover:bg-primary/5"
                }`}
              >
                {label}
              </Link>
            );
          })}
        </nav>

        <div className="mt-4 space-y-2 text-sm">
          {!shop.address && (
            <p className="rounded-xl bg-destructive/10 px-4 py-3 text-destructive">
              The shop&apos;s address isn&apos;t saved, so the labels have no return address.{" "}
              {canUse(admin.role, "settings") ? (
                <>
                  <Link href="/v1/admin/settings" className="font-bold underline">
                    Add it in Settings
                  </Link>
                  .
                </>
              ) : (
                "Ask an Admin to add it in Settings."
              )}
            </p>
          )}
          {more > 0 && (
            <p className="rounded-xl bg-primary/10 px-4 py-3">
              These are the oldest {MAX_RECEIPTS}. {more} more {more === 1 ? "is" : "are"} waiting: move these on once they&apos;re printed to see the
              rest.
            </p>
          )}
          {missing > 0 && (
            <p className="rounded-xl bg-primary/10 px-4 py-3">
              {missing} of the orders asked for {missing === 1 ? "isn't" : "aren't"} here: cancelled orders, and numbers that aren&apos;t orders, have
              no receipt.
            </p>
          )}
        </div>
      </div>

      {orders.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed p-8 text-center print:hidden">
          <p className="font-bold text-brand">Nothing to print</p>
          <p className="mt-1 text-muted-foreground">
            {status ? `There are no ${ORDER_STATUS_NAMES[status].toLowerCase()} orders right now.` : "None of these orders can have a receipt."}
          </p>
        </div>
      ) : (
        <div className="mt-8 space-y-8 print:mt-0 print:space-y-0">
          {orders.map((order) => (
            <article
              key={order.number}
              aria-label={`Order ${order.number}`}
              className={`mx-auto bg-white text-black shadow-lg ring-1 ring-black/10 print:break-after-page print:shadow-none print:ring-0 ${
                choice.paper === "label"
                  ? "h-[6in] w-[4in] p-[4mm] print:overflow-hidden"
                  : "w-full max-w-[210mm] p-[10mm] print:max-w-none print:p-0"
              }`}
            >
              {choice.paper === "label" ? (
                <ParcelLabel order={order} shop={shop} size="label" />
              ) : (
                <>
                  <ParcelLabel order={order} shop={shop} size="a4" />
                  <p className="my-[5mm] border-t border-dashed border-black pt-[1mm] text-center text-[8pt]" aria-hidden="true">
                    Cut here · stick the label above on the parcel · put the receipt below inside
                  </p>
                  <DeliveryReceipt order={order} shop={shop} site={site} />
                </>
              )}
            </article>
          ))}
        </div>
      )}
    </>
  );
}

function ReceiptsSkeleton() {
  return (
    <Loading label="Loading the receipts…">
      <Skeleton className="h-10 w-72 max-w-full" />
      <Skeleton className="mx-auto mt-8 h-[60vh] w-full max-w-[210mm] rounded-none" />
    </Loading>
  );
}

export default function ReceiptsPage({ searchParams }: PageProps<"/v1/admin/orders/receipts">) {
  return (
    <Suspense fallback={<ReceiptsSkeleton />}>
      <Receipts searchParams={searchParams} />
    </Suspense>
  );
}
