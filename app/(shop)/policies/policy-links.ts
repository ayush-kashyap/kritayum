import { FileText, Mail, PackageCheck, RotateCcw, ShieldCheck, type LucideIcon } from "lucide-react";

// The policy pages, in the order the side menu, the overview and the footer list them
export const POLICY_PAGES: { href: string; title: string; short: string; description: string; icon: LucideIcon }[] = [
  {
    href: "/policies/shipping",
    title: "Shipping and delivery",
    short: "Shipping",
    description: "Where we deliver, what shipping costs, and how to follow an order.",
    icon: PackageCheck,
  },
  {
    href: "/policies/returns",
    title: "Cancellations, returns and refunds",
    short: "Returns and refunds",
    description: "When an order can be cancelled, how returns work, and how refunds are paid.",
    icon: RotateCcw,
  },
  {
    href: "/policies/terms",
    title: "Terms of use",
    short: "Terms",
    description: "The terms for using kritayum.in and buying from Kritayum.",
    icon: FileText,
  },
  {
    href: "/policies/privacy",
    title: "Privacy policy",
    short: "Privacy",
    description: "What we collect, why, who we share it with, and your choices.",
    icon: ShieldCheck,
  },
  {
    href: "/policies/contact",
    title: "Contact us",
    short: "Contact",
    description: "How to reach us about an order, a complaint or anything else.",
    icon: Mail,
  },
];

// When the policies were last changed. Update it with any change to what they say.
export const POLICIES_UPDATED = "23 December 2026";
