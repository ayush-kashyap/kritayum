import Image from "next/image";
import type { ReactNode } from "react";
import logo from "@/app/assets/logo.svg";
import { formatPhone } from "@/app/(shop)/account/account-ui";
import { formatRupees } from "@/app/lib/cart-rules";
import { printPlaces } from "@/app/lib/custom-print";
import { formatOrderDate, type OrderView } from "@/app/lib/order-rules";
import type { ReceiptShop } from "@/app/lib/receipts";
import { SUPPORT_EMAIL } from "@/app/lib/site";

// What's printed for one order. Black on white with borders, never filled boxes or light text, so it
// prints the same on a thermal label printer, in black and white, and with background graphics off.

const lines = (text: string) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

function Small({ children }: { children: ReactNode }) {
  return <p className="text-[8pt] font-bold tracking-[0.12em] uppercase">{children}</p>;
}

function Address({ order, large }: { order: OrderView; large?: boolean }) {
  const { address } = order;
  return (
    <div className={large ? "text-[12pt] leading-snug" : "text-[10pt] leading-snug"}>
      <p className={`font-bold ${large ? "text-[15pt]" : "text-[11pt]"}`}>{address.fullName}</p>
      <p>{address.line1}</p>
      {address.line2 && <p>{address.line2}</p>}
      {address.landmark && <p>Near {address.landmark}</p>}
      <p>
        {address.city}, {address.state}
      </p>
      <p className={`font-bold ${large ? "text-[16pt]" : "text-[12pt]"}`}>PIN {address.pincode}</p>
      <p className="mt-1 font-bold">Phone {formatPhone(address.phone)}</p>
    </div>
  );
}

function From({ shop }: { shop: ReceiptShop }) {
  const address = lines(shop.address);
  return (
    <div className="text-[9pt] leading-snug">
      <p className="font-bold">{shop.legalName || "Kritayum"}</p>
      {address.map((line) => (
        <p key={line}>{line}</p>
      ))}
      {shop.phone && <p>Phone {shop.phone}</p>}
      <p>{SUPPORT_EMAIL}</p>
    </div>
  );
}

// Cash to collect, or that there's none: the first thing the courier needs to see
function PaymentBox({ order }: { order: OrderView }) {
  const cash = order.paymentMethod === "cod";
  return (
    <div className="flex items-center justify-between gap-4 border-[2.5pt] border-black px-[4mm] py-[2.5mm]">
      <p className="text-[13pt] leading-tight font-bold uppercase">{cash ? "Cash on delivery" : "Prepaid"}</p>
      <p className="text-right text-[13pt] leading-tight font-bold">{cash ? `Collect ${formatRupees(order.total)}` : "Don't collect cash"}</p>
    </div>
  );
}

const pieces = (order: OrderView) => order.items.reduce((sum, item) => sum + item.quantity, 0);

// The label for the outside of the parcel
export function ParcelLabel({ order, shop, size }: { order: OrderView; shop: ReceiptShop; size: "a4" | "label" }) {
  const count = pieces(order);
  const shipment = order.shipment;
  const header = (
    <div className="flex items-start justify-between gap-4">
      <Image src={logo} alt="Kritayum" className="h-[11mm] w-auto" />
      <div className="text-right">
        <Small>Order</Small>
        <p className="font-mono text-[15pt] leading-tight font-bold">{order.number}</p>
        <p className="text-[9pt]">{formatOrderDate(order.placedAt)}</p>
      </div>
    </div>
  );
  const courier = shipment && (shipment.courier || shipment.trackingNumber) && (
    <p className="text-[10pt]">
      <span className="font-bold">{shipment.courier || "Courier"}</span>
      {shipment.trackingNumber && <span className="font-mono"> · {shipment.trackingNumber}</span>}
    </p>
  );
  const contents = (
    <p className="text-[9pt]">
      Contains {count} {count === 1 ? "piece" : "pieces"}
      {order.items.some((item) => item.design) ? ", printed to order" : ""}
    </p>
  );

  if (size === "label") {
    return (
      <div className="flex h-full flex-col gap-[3mm]">
        {header}
        <PaymentBox order={order} />
        <div className="flex-1 border-t-[1.5pt] border-black pt-[2.5mm]">
          <Small>Deliver to</Small>
          <div className="mt-1">
            <Address order={order} large />
          </div>
        </div>
        <div className="space-y-1 border-t-[1.5pt] border-black pt-[2.5mm]">
          {courier}
          {contents}
        </div>
        <div className="border-t border-black pt-[2mm]">
          <Small>From · return to</Small>
          <div className="mt-0.5">
            <From shop={shop} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-[3mm] border-[1.5pt] border-black p-[5mm]">
      {header}
      <PaymentBox order={order} />
      <div className="grid grid-cols-[3fr_2fr] gap-[6mm]">
        <div>
          <Small>Deliver to</Small>
          <div className="mt-1">
            <Address order={order} large />
          </div>
        </div>
        <div className="border-l border-black pl-[5mm]">
          <Small>From · return to</Small>
          <div className="mt-1">
            <From shop={shop} />
          </div>
          <div className="mt-[3mm] space-y-1">
            {courier}
            {contents}
          </div>
        </div>
      </div>
    </div>
  );
}

function TotalRow({ label, children, strong }: { label: string; children: ReactNode; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-6 ${strong ? "border-t-[1.5pt] border-black pt-[1.5mm] text-[12pt] font-bold" : ""}`}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

// The receipt that goes inside the parcel: what was bought and what it cost
export function DeliveryReceipt({ order, shop, site }: { order: OrderView; shop: ReceiptShop; site: string | null }) {
  const cash = order.paymentMethod === "cod";
  return (
    <div className="text-[10pt]">
      <div className="flex items-end justify-between gap-4 border-b-[1.5pt] border-black pb-[2mm]">
        <h2 className="text-[16pt] font-bold">Delivery receipt</h2>
        <p className="text-right">
          Order <span className="font-mono font-bold">{order.number}</span> · {formatOrderDate(order.placedAt)}
        </p>
      </div>

      <div className="mt-[4mm] grid grid-cols-2 gap-[6mm]">
        <div>
          <Small>For</Small>
          <p className="mt-1 font-bold">{order.address.fullName}</p>
          <p>
            {order.address.city}, {order.address.state} {order.address.pincode}
          </p>
        </div>
        <div>
          <Small>Sold by</Small>
          <div className="mt-1">
            <From shop={shop} />
            {shop.gstin && <p className="text-[9pt]">GSTIN {shop.gstin}</p>}
          </div>
        </div>
      </div>

      <table className="mt-[5mm] w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-black text-[8pt] tracking-[0.08em] uppercase">
            <th className="py-[1.5mm] pr-2 font-bold">Item</th>
            <th className="py-[1.5mm] pr-2 font-bold">Size</th>
            <th className="py-[1.5mm] pr-2 text-right font-bold">Qty</th>
            <th className="py-[1.5mm] pr-2 text-right font-bold">Price</th>
            <th className="py-[1.5mm] text-right font-bold">Amount</th>
          </tr>
        </thead>
        <tbody>
          {order.items.map((item, index) => (
            <tr
              key={`${item.productId}-${item.size}-${item.design?.id ?? "plain"}-${index}`}
              className="break-inside-avoid border-b border-black/40 align-top"
            >
              <td className="py-[1.5mm] pr-2">
                <p className="font-bold">{item.name}</p>
                {item.colour && <p className="text-[9pt]">{item.colour}</p>}
                {item.design && <p className="text-[9pt]">Custom print: {printPlaces(item.design.prints)}</p>}
              </td>
              <td className="py-[1.5mm] pr-2">{item.size}</td>
              <td className="py-[1.5mm] pr-2 text-right">{item.quantity}</td>
              <td className="py-[1.5mm] pr-2 text-right">{formatRupees(item.price)}</td>
              <td className="py-[1.5mm] text-right">{formatRupees(item.price * item.quantity)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <dl className="mt-[3mm] ml-auto w-[75mm] space-y-[1mm]">
        <TotalRow label="Items">{formatRupees(order.subtotal)}</TotalRow>
        <TotalRow label="Shipping">{order.delivery === 0 ? "Free" : formatRupees(order.delivery)}</TotalRow>
        {order.coupon && <TotalRow label={`Coupon ${order.coupon.code}`}>−{formatRupees(order.coupon.discount)}</TotalRow>}
        <TotalRow label="Total" strong>
          {formatRupees(order.total)}
        </TotalRow>
      </dl>
      <p className="mt-[3mm] text-right font-bold">{cash ? `Pay ${formatRupees(order.total)} in cash on delivery` : "Paid online"}</p>

      <div className="mt-[6mm] border-t border-black pt-[2mm] text-[9pt]">
        <p className="font-bold">Thank you for shopping with Kritayum.</p>
        <p>
          Questions about this order? Write to {SUPPORT_EMAIL}
          {site ? ` or visit ${site}` : ""}.
        </p>
      </div>
    </div>
  );
}
