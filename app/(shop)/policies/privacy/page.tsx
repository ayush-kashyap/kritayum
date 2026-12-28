import type { Metadata } from "next";
import Link from "next/link";
import { Ban, Cookie, MapPin, ShieldCheck } from "lucide-react";
import { getPolicyFacts } from "@/app/lib/shop-settings";
import { SUPPORT_EMAIL } from "@/app/lib/site";
import { EmailLink, PolicyList, PolicyNote, PolicyPage, PolicySection, policyLinkClass } from "../policy-ui";

export const metadata: Metadata = {
  title: "Privacy policy | Kritayum",
  description: "What Kritayum collects, why, who we share it with, how long we keep it, and your choices.",
  alternates: { canonical: "/policies/privacy" },
};

const SECTIONS = [
  { id: "collect", title: "What we collect" },
  { id: "cookies", title: "Cookies and storage" },
  { id: "use", title: "How we use it" },
  { id: "share", title: "Who we share it with" },
  { id: "where", title: "Where it's kept" },
  { id: "keep", title: "How long we keep it" },
  { id: "choices", title: "Your choices and rights" },
  { id: "security", title: "Keeping it safe" },
  { id: "changes", title: "Changes to this policy" },
];

// The cookies and browser storage the site uses: every one of them
const STORAGE = [
  { name: "kritayum_session", kind: "Cookie", purpose: "Keeps you signed in.", lasts: "30 days, or until you sign out" },
  { name: "cart", kind: "Cookie", purpose: "Remembers your bag before you sign in.", lasts: "30 days, or until you sign in" },
  {
    name: "kritayum_device",
    kind: "Cookie",
    purpose: "A random number that keeps limits on codes and sign-in tries to your own browser, so others on your network don't use up yours. It isn't linked to your account.",
    lasts: "1 year",
  },
  { name: "theme", kind: "Browser storage", purpose: "Remembers if you chose the light or dark look.", lasts: "Until you clear it" },
];

export default async function PrivacyPolicyPage() {
  const facts = await getPolicyFacts();
  const who = facts.legalName ? (
    <>
      Kritayum is run by <b>{facts.legalName}</b>, which decides how your data is used.{" "}
    </>
  ) : null;

  return (
    <PolicyPage
      title="Privacy policy"
      summary="We collect what we need to run your account and deliver your orders. We don't sell your data, and there are no advertising or tracking cookies."
      glance={[
        { icon: Ban, title: "Never sold", text: "We don't sell or rent your personal data." },
        { icon: Cookie, title: "No tracking cookies", text: "Only what keeps you signed in and remembers your bag." },
        { icon: MapPin, title: "Kept in India", text: "Our database is in Mumbai." },
        { icon: ShieldCheck, title: "Yours to delete", text: "Delete your account any time from the Privacy center." },
      ]}
      sections={SECTIONS}
    >
      <PolicySection id="collect" title="What we collect">
        <p>
          {who}This policy covers kritayum.in. For anything about your data, email <EmailLink email={SUPPORT_EMAIL} />.
        </p>
        <PolicyList>
          <li>
            <b>Your account:</b> your email address, name, gender and date of birth, which we ask when you sign up, and your mobile
            number if you add it.
          </li>
          <li>
            <b>Delivery addresses:</b> the name, mobile number, address, landmark, PIN code, city and state of each address you save.
          </li>
          <li>
            <b>Orders:</b> what you bought, the prices, the delivery address, how you paid (and Razorpay&apos;s references for an online
            payment), each order&apos;s progress, and any cancellation, return or replacement request with the reason and details you
            give.
          </li>
          <li>
            <b>Your bag</b>, and the coupon you&apos;ve applied.
          </li>
          <li>
            <b>Designs you upload</b> for custom prints, with any instructions you add.
          </li>
          <li>
            <b>Checkout visits:</b> when you open checkout while signed in, we note the day, how many pieces were in your bag and its
            total, and whether you started paying online or placed the order. This shows us how many people reach checkout and
            order.
          </li>
          <li>
            <b>Back-in-stock requests:</b> the product and size you ask us to tell you about. When it&apos;s back, we send you one email
            about it.
          </li>
          <li>
            <b>Emails:</b> which of our emails were sent to you and whether they were delivered, and whether you&apos;ve unsubscribed.
          </li>
          <li>
            <b>Your location, only if you ask:</b> when you choose &ldquo;Use my current location&rdquo; while adding an address, your
            device&apos;s location is sent to Google to find the address. We don&apos;t keep it.
          </li>
          <li>
            <b>Technical details:</b> to stop misuse, like guessing passwords or codes or asking for too many codes, we note when
            those requests were made, from which browser (by the random number in the kritayum_device cookie, kept only in scrambled
            form) and IP address. Your password and sign-in codes are stored only in scrambled (hashed) form.
          </li>
        </PolicyList>
      </PolicySection>

      <PolicySection id="cookies" title="Cookies and storage">
        <p>These are all the cookies and browser storage the site uses. None of them is for advertising or tracking.</p>
        <div className="overflow-x-auto rounded-2xl border">
          <table className="w-full min-w-lg text-left text-sm">
            <caption className="sr-only">Cookies and browser storage</caption>
            <thead className="bg-primary/5 text-brand">
              <tr>
                <th scope="col" className="px-4 py-3 font-bold">
                  Name
                </th>
                <th scope="col" className="px-4 py-3 font-bold">
                  What it&apos;s for
                </th>
                <th scope="col" className="px-4 py-3 font-bold">
                  How long
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {STORAGE.map((item) => (
                <tr key={item.name}>
                  <th scope="row" className="px-4 py-3 align-top">
                    <code className="font-mono text-sm font-bold">{item.name}</code>
                    <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{item.kind}</span>
                  </th>
                  <td className="px-4 py-3 align-top">{item.purpose}</td>
                  <td className="px-4 py-3 align-top">{item.lasts}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </PolicySection>

      <PolicySection id="use" title="How we use it">
        <PolicyList>
          <li>To sign you in and run your account.</li>
          <li>To take, prepare and deliver your orders, and handle cancellations, returns and refunds.</li>
          <li>To email you sign-in codes and updates about your orders.</li>
          <li>To send occasional news from Kritayum. Every such email has a link to unsubscribe.</li>
          <li>To answer your questions and complaints.</li>
          <li>To keep the site safe from misuse, and to keep the records the law asks for, like tax records.</li>
        </PolicyList>
      </PolicySection>

      <PolicySection id="share" title="Who we share it with">
        <p>We don&apos;t sell or rent your personal data. We share only what each of these needs to do its job for us:</p>
        <PolicyList>
          <li>
            <b>Delivery partners</b>: the name, mobile number and address an order goes to.
          </li>
          {facts.onlinePayments && (
            <li>
              <b>Razorpay</b>, for online payments. You give your payment details to Razorpay, not to us.
            </li>
          )}
          <li>
            <b>Our email service</b>, to send our emails.
          </li>
          <li>
            <b>The services the site runs on</b>: Amazon Web Services (the website), MongoDB Atlas (the database) and Cloudflare (photos and uploaded
            designs).
          </li>
          <li>
            <b>Google</b>, only when you choose to use your current location.
          </li>
          <li>Authorities, when the law requires it.</li>
        </PolicyList>
      </PolicySection>

      <PolicySection id="where" title="Where it's kept">
        <p>
          Our database is in Mumbai, India. Some of the services above may handle data outside India, under their own privacy and
          security commitments.
        </p>
      </PolicySection>

      <PolicySection id="keep" title="How long we keep it">
        <PolicyList>
          <li>Your account, addresses and bag: until you delete your account.</li>
          <li>Designs you upload: until you delete your account. Designs printed on an order are kept with the order.</li>
          <li>Checkout visits: 180 days, or until you delete your account.</li>
          <li>
            Back-in-stock requests: until you cancel them or delete your account. Once we&apos;ve emailed you about one, it&apos;s
            deleted 30 days later.
          </li>
          <li>
            Orders: kept after you delete your account, for our accounts, tax records and any questions about an order. They&apos;re no
            longer linked to a sign-in.
          </li>
          <li>
            Sign-in sessions end after 30 days. Sign-in codes stop working after 10 minutes and are deleted within a day; records
            of requests from a browser or IP address are deleted within a day.
          </li>
        </PolicyList>
      </PolicySection>

      <PolicySection id="choices" title="Your choices and rights">
        <p>Under India&apos;s Digital Personal Data Protection Act, 2023, you can see, correct and erase your data. Here&apos;s how:</p>
        <PolicyList>
          <li>
            <b>See it:</b> the{" "}
            <Link href="/account/privacy" className={policyLinkClass}>
              Privacy center
            </Link>{" "}
            shows what&apos;s stored with your account.
          </li>
          <li>
            <b>Correct it:</b> in{" "}
            <Link href="/account/settings" className={policyLinkClass}>
              Account settings
            </Link>{" "}
            and{" "}
            <Link href="/account/addresses" className={policyLinkClass}>
              Saved addresses
            </Link>
            .
          </li>
          <li>
            <b>Erase it:</b> delete your account from the Privacy center, with a code we email you to confirm.
          </li>
          <li>
            <b>Stop our news emails:</b> use the unsubscribe link in any of them.
          </li>
        </PolicyList>
        <PolicyNote>
          For anything else, or a complaint about how we handle your data, email <EmailLink email={SUPPORT_EMAIL} />
          {facts.grievanceOfficer && (
            <>
              , for our grievance officer, <b>{facts.grievanceOfficer}</b>
            </>
          )}
          .
        </PolicyNote>
      </PolicySection>

      <PolicySection id="security" title="Keeping it safe">
        <p>
          The site is served only over a secure connection (HTTPS). Passwords, sign-in codes and sessions are stored scrambled, the sign-in cookie
          can&apos;t be read by scripts on the page, and payment details stay with Razorpay. No system is perfectly secure, but we work
          to keep your data safe.
        </p>
      </PolicySection>

      <PolicySection id="changes" title="Changes to this policy">
        <p>We may update this policy. The date at the top says when it last changed.</p>
      </PolicySection>
    </PolicyPage>
  );
}
