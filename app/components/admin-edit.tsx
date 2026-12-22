"use client";

import Link from "next/link";
import { Pencil } from "lucide-react";
import { createContext, use, useEffect, useMemo, useState, type ReactNode } from "react";

// Admins browsing the shop see Edit buttons on what they can change in the admin panel: products,
// the menu and its categories. The pages are built ahead of time and shared by everyone, so whether
// the visitor is an admin is only known on their visit. The header's account menu looks up who's
// signed in anyway, and switches the buttons on when it's an admin (see site-header.tsx).
//
// The buttons only lead to the admin panel, which checks for itself who may use it.

const AdminModeContext = createContext<{ isAdmin: boolean; setAdmin: (isAdmin: boolean) => void }>({
  isAdmin: false,
  setAdmin: () => {},
});

export function AdminModeProvider({ children }: { children: ReactNode }) {
  const [isAdmin, setAdmin] = useState(false);
  const value = useMemo(() => ({ isAdmin, setAdmin }), [isAdmin]);
  return <AdminModeContext value={value}>{children}</AdminModeContext>;
}

// Shows or hides the Edit buttons. Rendered with the header's account menu, which knows who's signed in.
export function AdminModeSwitch({ isAdmin }: { isAdmin: boolean }) {
  const { setAdmin } = use(AdminModeContext);
  useEffect(() => setAdmin(isAdmin), [isAdmin, setAdmin]);
  return null;
}

export function useIsAdmin() {
  return use(AdminModeContext).isAdmin;
}

const VARIANTS = {
  // On the page's own background, or over a photo
  solid: "bg-primary text-primary-foreground shadow-md",
  // On the menu strip, which is in the buttons' colour
  inverse: "bg-nav-foreground text-nav",
};

// An Edit button leading to the admin panel's page for something shown here. Only admins see it.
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
  const isAdmin = useIsAdmin();
  if (!isAdmin) return null;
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
