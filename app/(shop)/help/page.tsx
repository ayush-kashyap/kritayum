import type { Metadata } from "next";
import Link from "next/link";
import { ChevronDown, ChevronRight, Mail } from "lucide-react";
import type { ReactNode } from "react";
import { formatRupees } from "@/app/lib/cart-rules";
import { getPolicyFacts, type PolicyFacts } from "@/app/lib/shop-settings";
import { CONTACTS } from "@/app/lib/site";
import { dayCount, dayRange } from "@/app/lib/store-details";
import { POLICY_PAGES } from "../policies/policy-links";

export const metadata: Metadata = {
  title: "Help center | Kritayum",
  description: "Answers about Kritayum orders, payment, delivery, cancellations and returns, signing in and your account.",
  alternates: { canonical: "/help" },
};

const linkClass = "font-bold text-brand underline underline-offset-4 hover:opacity-80";

type Topic = { id: string; title: string; questions: { question: string; answer: ReactNode }[] };

// Orders, delivery and returns. They say only what the shop's rules do, as the policy pages do, with
// the numbers from the admin panel's settings (left out while they aren't filled in).
function shoppingTopics({ onlinePayments, dispatchDays, deliveryDaysMin, deliveryDaysMax, cancellationCharge, refundDays }: PolicyFacts): Topic[] {
  const delivery = deliveryDaysMin !== null && deliveryDaysMax !== null ? dayRange(deliveryDaysMin, deliveryDaysMax) : null;
  const shipping = dispatchDays !== null ? `We ship within ${dayCount(dispatchDays)}` : null;
  let deliveryTime = "It depends on where you are. We email you as soon as your order ships.";
  if (shipping && delivery) deliveryTime = `${shipping}, and delivery usually takes ${delivery} after that.`;
  else if (shipping) deliveryTime = `${shipping}, and email you as soon as your order ships.`;
  else if (delivery) deliveryTime = `Usually ${delivery} after it ships, depending on where you are.`;
  const charge = cancellationCharge > 0 ? formatRupees(cancellationCharge) : null;
  const ordersLink = (
    <Link href="/account/orders" className={linkClass}>
      My orders
    </Link>
  );
  return [
    {
      id: "orders",
      title: "Orders and payment",
      questions: [
        {
          question: "How can I pay?",
          answer: onlinePayments
            ? "Cash on delivery, with no extra charge, or online with UPI, cards, net banking or wallets through Razorpay."
            : "Cash on delivery, on every order, with no extra charge.",
        },
        {
          question: "Where can I see my orders?",
          answer: <>In {ordersLink}. Each order&apos;s page shows its steps, and we email you as it moves along.</>,
        },
        {
          question: "Can I change the delivery address?",
          answer:
            "Until the order is packed, you can change the name, mobile number and address lines from its page. The PIN code, city and state can't change.",
        },
      ],
    },
    {
      id: "delivery",
      title: "Delivery",
      questions: [
        { question: "Where do you deliver?", answer: "Anywhere in India. We don't ship outside India." },
        {
          question: "What does shipping cost?",
          answer: "Each product's fee is shown under its price, and charged once per order however many you buy. Your first order ships free.",
        },
        {
          question: "How long does delivery take?",
          answer: (
            <>
              {deliveryTime} See{" "}
              <Link href="/policies/shipping" className={linkClass}>
                shipping and delivery
              </Link>
              .
            </>
          ),
        },
      ],
    },
    {
      id: "returns",
      title: "Cancellations and returns",
      questions: [
        {
          question: "How do I cancel an order?",
          answer: (
            <>
              Open it in {ordersLink} and choose <b>Cancel order</b>. It&apos;s free until the order ships; after that, only an order paid online can
              be cancelled{charge ? `, for a ${charge} charge` : ""}, until it&apos;s delivered.
            </>
          ),
        },
        {
          question: "Can I return or exchange something?",
          answer: (
            <>
              Each product&apos;s page says whether it can be returned or exchanged, and for how many days after delivery. Ask from the order&apos;s
              page in {ordersLink}.
            </>
          ),
        },
        {
          question: "How are refunds paid?",
          answer: (
            <>
              Online payments go back to the account, card or wallet you paid with; for cash on delivery, we email you to arrange it.
              {refundDays !== null && ` We pay them within ${dayCount(refundDays)} of the cancellation, or of the return reaching us.`} See{" "}
              <Link href="/policies/returns" className={linkClass}>
                cancellations, returns and refunds
              </Link>
              .
            </>
          ),
        },
      ],
    },
  ];
}

const ACCOUNT_TOPICS: Topic[] = [
  {
    id: "signing-in",
    title: "Signing in",
    questions: [
      {
        question: "How do I sign in or create an account?",
        answer: (
          <>
            Choose the profile icon at the top of any page, then <b>Sign in / Sign up</b>, and sign in with your email
            address and password. New here? Choose <b>Create an account</b>: we&apos;ll email you a 6-digit code, then ask
            for your name, gender, date of birth and a password of your choice.
          </>
        ),
      },
      {
        question: "Do I need a password?",
        answer:
          "Yes. You choose one when you create your account, and you need it to use the site. If you signed up before passwords, we'll ask you to create one the next time you visit, or choose Forgot password? on the sign-in page. Change it any time in the Account center.",
      },
      {
        question: "I forgot my password",
        answer:
          "On the sign-in page, choose Forgot password? and enter your email. We'll email you a code, and once you enter it you can choose a new password. You'll be signed out on your other devices.",
      },
      {
        question: "I didn't get my code",
        answer:
          "Check your spam or promotions folder, and make sure the email address is spelled correctly. You can ask for a new code after a minute, and each time after that you wait twice as long (2 minutes, then 4, and so on). We send at most 3 codes in 5 minutes and 6 a day, to each device and email address, so others on your Wi-Fi or mobile network can't use up yours. Always use the latest code you received.",
      },
      {
        question: "My code doesn't work",
        answer:
          "Codes expire after 10 minutes and stop working after 5 wrong tries. For your safety, codes can be entered 5 times in half an hour; after that, the page shows how long to wait. Ask for a new code and enter the one from the newest email.",
      },
      {
        question: "How long do I stay signed in?",
        answer: "30 days on each device, or until you sign out. You can sign out from the profile menu or your account page.",
      },
    ],
  },
  {
    id: "your-account",
    title: "Your account",
    questions: [
      {
        question: "How do I change my name, mobile number or date of birth?",
        answer: (
          <>
            Go to <Link href="/account/settings" className={linkClass}>Account center</Link>, edit your personal details
            and choose <b>Save changes</b>.
          </>
        ),
      },
      {
        question: "How do I change my email address?",
        answer: (
          <>
            In <Link href="/account/settings" className={linkClass}>Account center</Link>, choose <b>Change email</b>.
            We&apos;ll send a code to the new address, and once you enter it you&apos;ll sign in with the new email.
          </>
        ),
      },
    ],
  },
  {
    id: "addresses",
    title: "Delivery addresses",
    questions: [
      {
        question: "How do I add or change a delivery address?",
        answer: (
          <>
            Go to <Link href="/account/addresses" className={linkClass}>Addresses</Link> to add, edit or remove an
            address. You can save up to 20.
          </>
        ),
      },
      {
        question: "How does the PIN code search work?",
        answer:
          "Type your 6-digit PIN code and pick your area from the list of post offices in it, which comes from India Post. We fill in the area, city and state; you add your flat, house number and street, and can change the area. To change the city or state, change the PIN code. When you're at the delivery address, you can use \"Use current location\" instead: it finds your PIN code and area with Google Maps. Your location is sent to Google only for this, and we don't keep it.",
      },
      {
        question: "What is a default address?",
        answer:
          "It's the address we pick first for your orders, shown under \"Delivering to\" at the top of the page. Your first address becomes the default. To change it, choose another address from \"Delivering to\", or choose Set as default on it in Addresses.",
      },
    ],
  },
  {
    id: "privacy",
    title: "Privacy and deleting your account",
    questions: [
      {
        question: "What information do you keep about me?",
        answer: (
          <>
            Your <Link href="/account/privacy" className={linkClass}>Privacy center</Link> lists everything stored with
            your account.
          </>
        ),
      },
      {
        question: "How do I delete my account?",
        answer: (
          <>
            In your <Link href="/account/privacy" className={linkClass}>Privacy center</Link>, choose{" "}
            <b>Delete account</b>. We&apos;ll email you a code to confirm it&apos;s you. Deleting removes your details
            and saved addresses for good.
          </>
        ),
      },
    ],
  },
];

export default async function HelpCenterPage() {
  const topics = [...shoppingTopics(await getPolicyFacts()), ...ACCOUNT_TOPICS];
  return (
    <main className="mx-auto w-full max-w-3xl px-5 pt-6 pb-16 sm:px-8 lg:pt-10">
      <p className="text-sm font-bold tracking-[0.2em] text-muted-foreground uppercase">Help center</p>
      <h1 className="mt-2 text-3xl font-bold text-brand sm:text-4xl">How can we help?</h1>
      <p className="mt-2 text-muted-foreground">Answers about orders, delivery, returns and your account.</p>

      <nav aria-label="Help topics" className="mt-8">
        <ul className="flex flex-wrap gap-2">
          {topics.map((topic) => (
            <li key={topic.id}>
              <a
                href={`#${topic.id}`}
                className="inline-flex rounded-full border border-primary/40 px-4 py-2 text-sm font-bold text-brand hover:bg-primary/5"
              >
                {topic.title}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <div className="mt-10 space-y-10">
        {topics.map((topic) => (
          <section key={topic.id} id={topic.id} aria-labelledby={`${topic.id}-title`} className="scroll-mt-6">
            <h2 id={`${topic.id}-title`} className="text-2xl font-bold text-brand">
              {topic.title}
            </h2>
            <div className="mt-4 divide-y rounded-2xl border bg-card">
              {topic.questions.map(({ question, answer }) => (
                <details key={question} className="group">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 font-bold hover:text-brand [&::-webkit-details-marker]:hidden">
                    {question}
                    <ChevronDown
                      className="size-5 shrink-0 text-muted-foreground group-open:rotate-180 motion-safe:transition-transform"
                      aria-hidden="true"
                    />
                  </summary>
                  <div className="px-5 pb-5 leading-relaxed text-foreground/80">{answer}</div>
                </details>
              ))}
            </div>
          </section>
        ))}
      </div>

      <section aria-labelledby="policies-title" className="mt-12">
        <h2 id="policies-title" className="text-2xl font-bold text-brand">
          Shipping, returns and our policies
        </h2>
        <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {POLICY_PAGES.filter((page) => page.href !== "/policies/contact").map(({ href, title, icon: Icon }) => (
            <li key={href}>
              <Link href={href} className="group flex items-center gap-3 rounded-2xl border bg-card px-4 py-3.5 font-bold hover:border-primary hover:text-brand">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-brand">
                  <Icon className="size-4.5" aria-hidden="true" />
                </span>
                <span className="flex-1">{title}</span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground group-hover:text-brand" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="contact-title" className="mt-12 rounded-2xl bg-primary p-6 text-primary-foreground sm:p-8">
        <div className="flex items-center gap-4">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary-foreground/15">
            <Mail className="size-6" aria-hidden="true" />
          </span>
          <div>
            <h2 id="contact-title" className="text-xl font-bold">
              Still need help?
            </h2>
            <p className="mt-1 opacity-90">Email us and we&apos;ll get back to you.</p>
          </div>
        </div>
        <dl className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {CONTACTS.map((contact) => (
            <div key={contact.email} className="rounded-xl bg-primary-foreground/10 px-4 py-3">
              <dt className="text-sm opacity-90">{contact.label}</dt>
              <dd className="mt-0.5">
                <a
                  href={`mailto:${contact.email}`}
                  className="font-bold wrap-break-word underline underline-offset-4 hover:opacity-80"
                >
                  {contact.email}
                </a>
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </main>
  );
}
