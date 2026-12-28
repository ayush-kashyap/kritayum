import type { Metadata } from "next";
import Link from "next/link";
import { Banknote, Gift, MapPin, PackageCheck } from "lucide-react";
import { getPolicyFacts } from "@/app/lib/shop-settings";
import { SUPPORT_EMAIL } from "@/app/lib/site";
import { dayCount, dayRange } from "@/app/lib/store-details";
import { EmailLink, PolicyList, PolicyNote, PolicyPage, PolicySection, policyLinkClass } from "../policy-ui";

export const metadata: Metadata = {
  title: "Shipping and delivery | Kritayum",
  description: "Where Kritayum delivers, what shipping costs, cash on delivery, and how to follow your order.",
  alternates: { canonical: "/policies/shipping" },
};

const SECTIONS = [
  { id: "where", title: "Where we deliver" },
  { id: "fees", title: "Shipping fees" },
  { id: "timing", title: "When it ships and arrives" },
  { id: "tracking", title: "Following your order" },
  { id: "address", title: "Changing the address" },
  { id: "paying", title: "Paying" },
  { id: "problems", title: "If something's wrong" },
];

export default async function ShippingPolicyPage() {
  const facts = await getPolicyFacts();
  const { dispatchDays, deliveryDaysMin, deliveryDaysMax } = facts;
  const delivery = deliveryDaysMin !== null && deliveryDaysMax !== null ? dayRange(deliveryDaysMin, deliveryDaysMax) : null;

  return (
    <PolicyPage
      title="Shipping and delivery"
      summary="We deliver across India. Every product's shipping fee is shown before you pay, your first order ships free, and you can pay in cash when it arrives."
      glance={[
        { icon: MapPin, title: "Across India", text: "We deliver to addresses in every state and union territory." },
        { icon: PackageCheck, title: "One fee per product", text: "Charged once per order, however many pieces you buy." },
        { icon: Gift, title: "First order ships free", text: "Every shipping fee on your first order is waived." },
        { icon: Banknote, title: "Cash on delivery", text: "On every order, with no extra charge." },
      ]}
      sections={SECTIONS}
    >
      <PolicySection id="where" title="Where we deliver">
        <p>
          We deliver to addresses in India. When you add an address, enter its 6-digit PIN code and we look up the city and state for
          you. We don&apos;t ship outside India.
        </p>
      </PolicySection>

      <PolicySection id="fees" title="Shipping fees">
        <p>
          Each product has its own shipping fee, shown on its page under the price, in your bag and at checkout, so you know the total
          before you pay. Some products ship free.
        </p>
        <PolicyList>
          <li>
            <b>Once per product.</b> A product&apos;s fee is charged once per order, however many pieces or sizes of it you buy: five
            T-shirts with a ₹50 fee cost ₹50 to ship.
          </li>
          <li>
            <b>Your first order ships free.</b> Every shipping fee on it is waived. Orders that were cancelled, or never paid for,
            don&apos;t count.
          </li>
        </PolicyList>
      </PolicySection>

      <PolicySection id="timing" title="When it ships and arrives">
        {dispatchDays !== null || delivery ? (
          <PolicyList>
            {dispatchDays !== null && (
              <li>
                We ship orders within <b>{dayCount(dispatchDays)}</b> of their being placed.
              </li>
            )}
            {delivery && (
              <li>
                Delivery usually takes <b>{delivery}</b> after that, depending on where you are.
              </li>
            )}
          </PolicyList>
        ) : (
          <p>How long delivery takes depends on where you are. We email you as soon as your order ships.</p>
        )}
        <p>Orders paid online are prepared once the payment goes through.</p>
      </PolicySection>

      <PolicySection id="tracking" title="Following your order">
        <p>
          Every order has its own page in{" "}
          <Link href="/account/orders" className={policyLinkClass}>
            My orders
          </Link>
          , showing each step: placed, packed, shipped, out for delivery and delivered, with the date of each.
        </p>
        <p>
          We email you when your order is placed, when it ships (with the courier and tracking number when we have them), when
          it&apos;s out for delivery, and when it&apos;s delivered.
        </p>
      </PolicySection>

      <PolicySection id="address" title="Changing the address">
        <p>
          Until your order is packed, you can change the name, mobile number and address lines from the order&apos;s page. The PIN code,
          city and state can&apos;t change, because they decide how it ships.
        </p>
        <PolicyNote>
          To have it delivered somewhere else, cancel the order (it&apos;s free before it ships) and place a new one to the new address.
        </PolicyNote>
      </PolicySection>

      <PolicySection id="paying" title="Paying">
        <PolicyList>
          <li>
            <b>Cash on delivery</b> is available on every order across India, with no extra charge. Pay in cash when it arrives.
          </li>
          {facts.onlinePayments && (
            <li>
              <b>Pay online</b> with UPI, cards, net banking or wallets, through Razorpay.
            </li>
          )}
        </PolicyList>
      </PolicySection>

      <PolicySection id="problems" title="If something's wrong">
        <p>
          If your parcel arrives damaged, or something in it is wrong or missing, email <EmailLink email={SUPPORT_EMAIL} /> with your
          order number. Where the product can be returned or replaced, you can also ask for that from the order&apos;s page: see{" "}
          <Link href="/policies/returns" className={policyLinkClass}>
            cancellations, returns and refunds
          </Link>
          .
        </p>
      </PolicySection>
    </PolicyPage>
  );
}
