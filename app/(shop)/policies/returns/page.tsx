import type { Metadata } from "next";
import Link from "next/link";
import { CircleX, RotateCcw, Wallet } from "lucide-react";
import { formatRupees } from "@/app/lib/cart-rules";
import { getPolicyFacts } from "@/app/lib/shop-settings";
import { SUPPORT_EMAIL } from "@/app/lib/site";
import { dayCount } from "@/app/lib/store-details";
import { EmailLink, PolicyList, PolicyNote, PolicyPage, PolicySection, policyLinkClass } from "../policy-ui";

export const metadata: Metadata = {
  title: "Cancellations, returns and refunds | Kritayum",
  description: "When a Kritayum order can be cancelled, how returns and replacements work, and how refunds are paid.",
  alternates: { canonical: "/policies/returns" },
};

const SECTIONS = [
  { id: "cancelling", title: "Cancelling an order" },
  { id: "returns", title: "Returns and replacements" },
  { id: "asking", title: "Asking for a return or replacement" },
  { id: "refunds", title: "Refunds" },
];

export default async function ReturnsPolicyPage() {
  const { cancellationCharge, refundDays } = await getPolicyFacts();
  const charge = cancellationCharge > 0 ? formatRupees(cancellationCharge) : null;

  const steps: { when: string; cod: string; online: string }[] = [
    { when: "Placed or packed", cod: "Free", online: "Free, with the whole amount refunded" },
    {
      when: "Shipped or out for delivery",
      cod: "Can't be cancelled",
      online: charge ? `With a ${charge} cancellation charge, taken from the refund` : "Free, with the whole amount refunded",
    },
    { when: "Delivered", cod: "Can't be cancelled: ask for a return", online: "Can't be cancelled: ask for a return" },
  ];

  return (
    <PolicyPage
      title="Cancellations, returns and refunds"
      summary="Cancel for free until your order ships. Each product's page says whether it can be returned or replaced, and for how long."
      glance={[
        { icon: CircleX, title: "Free cancellation", text: "Any order can be cancelled for free until it ships." },
        { icon: RotateCcw, title: "Returns per product", text: "Each product's page shows its returns, counted from delivery." },
        { icon: Wallet, title: "Refunds the way you paid", text: "Online payments are refunded to the same account or card." },
      ]}
      sections={SECTIONS}
    >
      <PolicySection id="cancelling" title="Cancelling an order">
        <p>
          Open the order in{" "}
          <Link href="/account/orders" className={policyLinkClass}>
            My orders
          </Link>{" "}
          and choose <b>Cancel order</b>. Before you confirm, it shows exactly what you&apos;ll get back. What&apos;s possible depends on how
          far the order has got:
        </p>
        <div className="overflow-x-auto rounded-2xl border">
          <table className="w-full min-w-lg text-left text-sm">
            <caption className="sr-only">Cancelling by the order&apos;s status and how it was paid</caption>
            <thead className="bg-primary/5 text-brand">
              <tr>
                <th scope="col" className="px-4 py-3 font-bold">
                  The order is
                </th>
                <th scope="col" className="px-4 py-3 font-bold">
                  Cash on delivery
                </th>
                <th scope="col" className="px-4 py-3 font-bold">
                  Paid online
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {steps.map((step) => (
                <tr key={step.when}>
                  <th scope="row" className="px-4 py-3 font-bold">
                    {step.when}
                  </th>
                  <td className="px-4 py-3">{step.cod}</td>
                  <td className="px-4 py-3">{step.online}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          We may also cancel an order ourselves, for example if a product is no longer available. We email you, the order&apos;s page
          shows it, and if you paid online, you get the whole amount back.
        </p>
      </PolicySection>

      <PolicySection id="returns" title="Returns and replacements">
        <p>Each product&apos;s page says under <b>Returns</b> which of these it has:</p>
        <PolicyList>
          <li>
            <b>Returns</b> (like &ldquo;7-day returns&rdquo;): within that many days of delivery, return it for a refund or ask for a
            replacement, such as another size.
          </li>
          <li>
            <b>Exchange</b> (like &ldquo;7-day exchange&rdquo;): within that many days of delivery, ask for a replacement. It can&apos;t
            be returned for a refund.
          </li>
          <li>
            <b>No returns</b>: it can&apos;t be returned or exchanged.
          </li>
        </PolicyList>
        <p>
          Your order keeps the policy the product had when you bought it, so a later change doesn&apos;t affect you. The days count from
          the date your order was delivered, shown on its page.
        </p>
        <PolicyNote>
          Customised pieces, printed with your own design, follow the policy shown on their product&apos;s page, like everything else.
        </PolicyNote>
      </PolicySection>

      <PolicySection id="asking" title="Asking for a return or replacement">
        <p>Once your order is delivered, open it in My orders. Each item that can go back has its own button. Choose:</p>
        <PolicyList>
          <li>a return or a replacement, as the product allows</li>
          <li>how many pieces</li>
          <li>for a replacement, the size you&apos;d like</li>
          <li>the reason, with any details that help</li>
        </PolicyList>
        <p>
          Each item can have one request. We email you about the next steps. If you can&apos;t find the button, or something arrived
          damaged or wrong, email <EmailLink email={SUPPORT_EMAIL} /> with your order number.
        </p>
      </PolicySection>

      <PolicySection id="refunds" title="Refunds">
        <PolicyList>
          <li>
            <b>Paid online:</b> refunded to the account, card or wallet you paid with.
          </li>
          <li>
            <b>Cash on delivery:</b> we email you to arrange where to send the refund.
          </li>
          <li>
            <b>The amount</b> is what you paid, less any cancellation charge. A coupon&apos;s discount isn&apos;t paid out.
          </li>
          {refundDays !== null && (
            <li>
              <b>When:</b> we pay refunds within {dayCount(refundDays)} of the cancellation, or of the returned item reaching us. Your
              bank or card may take a little longer to show it.
            </li>
          )}
        </PolicyList>
      </PolicySection>
    </PolicyPage>
  );
}
