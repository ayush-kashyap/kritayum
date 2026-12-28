import type { Metadata } from "next";
import Link from "next/link";
import { MAX_CART_ITEMS, MAX_QUANTITY } from "@/app/lib/cart-rules";
import { getPolicyFacts } from "@/app/lib/shop-settings";
import { SUPPORT_EMAIL } from "@/app/lib/site";
import { EmailLink, PolicyList, PolicyNote, PolicyPage, PolicySection, policyLinkClass } from "../policy-ui";

export const metadata: Metadata = {
  title: "Terms of use | Kritayum",
  description: "The terms for using kritayum.in and buying from Kritayum: accounts, prices, orders, payments, coupons and custom prints.",
  alternates: { canonical: "/policies/terms" },
};

const SECTIONS = [
  { id: "about", title: "About these terms" },
  { id: "account", title: "Your account" },
  { id: "products", title: "Products and prices" },
  { id: "orders", title: "Orders" },
  { id: "payment", title: "Payment" },
  { id: "coupons", title: "Coupons" },
  { id: "delivery", title: "Shipping, cancelling and returns" },
  { id: "custom", title: "Custom prints" },
  { id: "content", title: "Our content" },
  { id: "fair-use", title: "Using the site fairly" },
  { id: "liability", title: "Our responsibility" },
  { id: "law", title: "Law and complaints" },
  { id: "changes", title: "Changes to these terms" },
];

export default async function TermsPage() {
  const facts = await getPolicyFacts();
  const runBy = facts.legalName ? (
    <>
      Kritayum is run by <b>{facts.legalName}</b>
      {facts.address && <>, {facts.address.split("\n").join(", ")}</>}.
    </>
  ) : null;

  return (
    <PolicyPage
      title="Terms of use"
      summary="The terms for using kritayum.in and for buying from Kritayum. They're written to be read: please do."
      sections={SECTIONS}
    >
      <PolicySection id="about" title="About these terms">
        <p>
          These terms apply when you use kritayum.in and when you buy from Kritayum (&ldquo;we&rdquo;, &ldquo;us&rdquo;). {runBy} By
          using the site or placing an order, you agree to them, and to our{" "}
          <Link href="/policies/privacy" className={policyLinkClass}>
            privacy policy
          </Link>
          .
        </p>
        <p>If you&apos;re under 18, use Kritayum with a parent or guardian, who agrees to these terms for you.</p>
      </PolicySection>

      <PolicySection id="account" title="Your account">
        <PolicyList>
          <li>
            You sign in with your email and a password you choose. Keep your password to yourself, and keep your email secure:
            anyone who can read it can reset your password with a code we email you.
          </li>
          <li>Keep your details, like your name, mobile number and addresses, correct, so orders reach you.</li>
          <li>
            You can delete your account at any time from the{" "}
            <Link href="/account/privacy" className={policyLinkClass}>
              Privacy center
            </Link>
            . Your orders are kept, as the privacy policy explains.
          </li>
        </PolicyList>
      </PolicySection>

      <PolicySection id="products" title="Products and prices">
        <PolicyList>
          <li>Prices are in Indian rupees and include all taxes. Shipping fees are shown separately, before you pay.</li>
          <li>Prices can change, but an order keeps the prices it was placed at.</li>
          <li>
            We show products as accurately as we can, but colours can look a little different on different screens. Size charts are a
            guide to help you choose.
          </li>
        </PolicyList>
      </PolicySection>

      <PolicySection id="orders" title="Orders">
        <PolicyList>
          <li>
            Placing an order is an offer to buy. You get an order number (like KYM48302917) and an email once it&apos;s placed; an order
            paid online is placed once the payment goes through.
          </li>
          <li>
            A bag can hold up to {MAX_CART_ITEMS} items, and up to {MAX_QUANTITY} pieces of each.
          </li>
          <li>
            We may cancel an order, for example if a product is no longer available or was listed with a clear mistake in its price. If
            you paid online, you get the whole amount back.
          </li>
        </PolicyList>
      </PolicySection>

      <PolicySection id="payment" title="Payment">
        <PolicyList>
          <li>Pay with cash on delivery, available on every order across India with no extra charge.</li>
          {facts.onlinePayments && (
            <li>
              Or pay online with UPI, cards, net banking or wallets, through Razorpay. Razorpay handles your payment details: we never see
              or keep your card or bank details, only Razorpay&apos;s references for the payment.
            </li>
          )}
        </PolicyList>
      </PolicySection>

      <PolicySection id="coupons" title="Coupons">
        <PolicyList>
          <li>Coupons are for signed-in customers, and one can be used per order.</li>
          <li>
            Each coupon has its own conditions, shown in your bag: like a minimum spend, the products it&apos;s for, its dates, whether
            it&apos;s for a first order, and how many times it can be used.
          </li>
          <li>A coupon can be paused or end. It has no cash value, and its discount isn&apos;t paid out in a refund.</li>
        </PolicyList>
      </PolicySection>

      <PolicySection id="delivery" title="Shipping, cancelling and returns">
        <p>
          See{" "}
          <Link href="/policies/shipping" className={policyLinkClass}>
            shipping and delivery
          </Link>{" "}
          and{" "}
          <Link href="/policies/returns" className={policyLinkClass}>
            cancellations, returns and refunds
          </Link>
          . They&apos;re part of these terms.
        </p>
      </PolicySection>

      <PolicySection id="custom" title="Custom prints">
        <p>Some products can be printed with your own design. When you upload one:</p>
        <PolicyList>
          <li>You confirm it&apos;s yours, or that you have permission to use it, and that printing it breaks no one&apos;s rights.</li>
          <li>
            It mustn&apos;t be unlawful, hateful, obscene or threatening, or use someone else&apos;s trademark or artwork without
            permission.
          </li>
          <li>
            We print it as you upload it, without editing it, so check it&apos;s clear and sharp. Printed colours can differ a little
            from your screen.
          </li>
          <li>We may refuse to print a design that breaks these rules. We then cancel the order and refund what you paid.</li>
          <li>We use your design only to make your order, and keep it with the order.</li>
        </PolicyList>
      </PolicySection>

      <PolicySection id="content" title="Our content">
        <p>
          The photos, text, logo and design of kritayum.in belong to Kritayum. Please don&apos;t copy them for use elsewhere without
          our permission.
        </p>
      </PolicySection>

      <PolicySection id="fair-use" title="Using the site fairly">
        <p>
          Don&apos;t misuse the site: for example, by trying to get into accounts that aren&apos;t yours, interfering with how it works,
          copying it with automated tools, or misusing coupons. We may close an account that does.
        </p>
      </PolicySection>

      <PolicySection id="liability" title="Our responsibility">
        <p>
          As far as the law allows, our responsibility for an order is limited to what you paid for it. Nothing in these terms takes
          away your rights under Indian consumer law.
        </p>
      </PolicySection>

      <PolicySection id="law" title="Law and complaints">
        <p>These terms are governed by the laws of India.</p>
        <PolicyNote>
          For a complaint, email <EmailLink email={SUPPORT_EMAIL} />
          {facts.grievanceOfficer && (
            <>
              , for our grievance officer, <b>{facts.grievanceOfficer}</b>
            </>
          )}
          . We acknowledge complaints within 48 hours and aim to resolve them within a month.
        </PolicyNote>
      </PolicySection>

      <PolicySection id="changes" title="Changes to these terms">
        <p>
          We may update these terms. The date at the top says when they last changed. An order follows the terms in place when it
          was placed.
        </p>
      </PolicySection>
    </PolicyPage>
  );
}
