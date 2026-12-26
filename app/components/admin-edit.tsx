"use client";

import Link from "next/link";
import { Pencil } from "lucide-react";
import { createContext, use, useEffect, useMemo, useState, type ReactNode } from "react";

// The team browsing the shop see Edit buttons on what their role lets them change in the admin
// panel: products (Products), and the menu and its categories (Menu). The pages are built ahead of
// time and shared by everyone, so who the visitor is is only known on their visit. The header's
// account menu looks up who's signed in anyway, and switches on the buttons their role allows (see
// site-header.tsx).
//
// The buttons only lead to the admin panel, which checks for itself who may use it.

// What the visitor can edit from the shop, by part of the admin panel
type Editable = { products: boolean; menu: boolean };
const NOTHING: Editable = { products: false, menu: false };

const AdminModeContext = createContext<{ editable: Editable; setEditable: (editable: Editable) => void }>({
  editable: NOTHING,
  setEditable: () => {},
});

export function AdminModeProvider({ children }: { children: ReactNode }) {
  const [editable, setEditable] = useState(NOTHING);
  const value = useMemo(() => ({ editable, setEditable }), [editable]);
  return <AdminModeContext value={value}>{children}</AdminModeContext>;
}

// Shows or hides the Edit buttons. Rendered with the header's account menu, which knows who's signed in.
export function AdminModeSwitch({ products, menu }: Editable) {
  const { setEditable } = use(AdminModeContext);
  useEffect(() => setEditable({ products, menu }), [products, menu, setEditable]);
  return null;
}

// Whether the visitor can edit this part from the shop
export function useCanEdit(area: keyof Editable) {
  return use(AdminModeContext).editable[area];
}

// The part of the panel an Edit button leads to, from its address. Any other address shows to nobody.
const areaOf = (href: string): keyof Editable | null =>
  href.startsWith("/v1/admin/products") ? "products" : href.startsWith("/v1/admin/menu") ? "menu" : null;

const VARIANTS = {
  // On the page's own background, or over a photo
  solid: "bg-primary text-primary-foreground shadow-md",
  // On the menu strip, which is in the buttons' colour
  inverse: "bg-nav-foreground text-nav",
};

// An Edit button leading to the admin panel's page for something shown here. Only people whose role
// includes that part of the panel see it.
// label names what it edits, like "Edit Striped Shirt", for screen readers and as a tooltip.
export function AdminEditLink({
  href,
  label,
  children = "Edit",
  variant = "solid",
  className = "",
}: {
  href: string;
  label: string;
  children?: ReactNode;
  variant?: keyof typeof VARIANTS;
  className?: string;
}) {
  const { editable } = use(AdminModeContext);
  const area = areaOf(href);
  if (!area || !editable[area]) return null;
  return (
    <Link
      href={href}
      // A page full of product cards would otherwise fetch an admin page for each
      prefetch={false}
      aria-label={label}
      title={label}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold whitespace-nowrap hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${VARIANTS[variant]} ${className}`}
    >
      <Pencil className="size-3.5" aria-hidden="true" />
      {children}
    </Link>
  );
}
