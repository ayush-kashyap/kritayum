import { LayoutGrid, LifeBuoy, MapPin, Package, ShieldCheck, UserRoundCog, type LucideIcon } from "lucide-react";

export type AccountSection = { href: string; title: string; description: string; icon: LucideIcon };

// The parts of the account area, in the order the side menu and the overview cards show them
export const ACCOUNT_SECTIONS: AccountSection[] = [
  {
    href: "/account/orders",
    title: "Orders",
    description: "See the orders you've placed",
    icon: Package,
  },
  {
    href: "/account/addresses",
    title: "Addresses",
    description: "Add, edit and choose your default delivery address",
    icon: MapPin,
  },
  {
    href: "/account/settings",
    title: "Account center",
    description: "Your name, email, password, mobile number and other details",
    icon: UserRoundCog,
  },
  {
    href: "/account/privacy",
    title: "Privacy center",
    description: "See what we keep about you, or delete your account",
    icon: ShieldCheck,
  },
  {
    href: "/help",
    title: "Help center",
    description: "Answers about signing in, your account and addresses",
    icon: LifeBuoy,
  },
];

export const OVERVIEW_SECTION = { href: "/account", title: "Overview", icon: LayoutGrid };
