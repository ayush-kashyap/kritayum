"use client";

import Link from "next/link";
import { ChevronDown, CircleHelp, Menu, Package, User, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type Ref } from "react";
import { adminMenuPath } from "@/app/lib/admin-links";
import type { MenuCategory } from "@/app/lib/category-tree";
import { AdminEditLink } from "./admin-edit";
import ThemeToggle from "./theme-toggle";

// Below the categories: the customer's own pages and help
const ACCOUNT_LINKS = [
  { href: "/account", label: "Account", icon: User },
  { href: "/account/orders", label: "Orders", icon: Package },
  { href: "/help", label: "Help", icon: CircleHelp },
];

// Menu button and drop-down panel for screens too narrow for the full header menu. Top items with
// categories under them open in place to show them.
export default function MobileMenu({ categories }: { categories: MenuCategory[] }) {
  const [open, setOpen] = useState(false);
  // The path of the top item showing its categories
  const [expanded, setExpanded] = useState<string | null>(null);
  const panelId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);

  // However it closes, the focus goes back to the menu button, rather than to the top of the page
  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [open]);

  const close = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };

  return (
    <div className="lg:hidden">
      <MenuButton ref={buttonRef} open={open} panelId={panelId} onClick={() => setOpen((isOpen) => !isOpen)} />

      {open && (
        <>
          {/* Tapping the page around the menu closes it */}
          <div className="fixed inset-x-0 top-16 bottom-0 z-40 bg-black/30" aria-hidden="true" onClick={close} />
          {/* Scrolls on its own when a long list of categories is open */}
          <div
            id={panelId}
            className="absolute inset-x-0 top-full z-50 max-h-[calc(100dvh-4rem)] overflow-y-auto overscroll-contain border-y bg-background shadow-md"
          >
            <nav aria-label="Main">
              <ul className="py-2">
                {categories.map((category, index) => {
                  const isExpanded = expanded === category.path;
                  const listId = `${panelId}-${index}`;
                  return (
                    <li key={category.path}>
                      <div className="flex">
                        <Link
                          href={category.path}
                          className="flex-1 px-6 py-3 text-lg font-bold text-brand hover:bg-primary/5"
                          onClick={close}
                        >
                          {category.name}
                        </Link>
                        {category.children.length > 0 && (
                          <button
                            type="button"
                            className="flex cursor-pointer items-center px-6 text-brand hover:bg-primary/5"
                            aria-label={`${category.name} categories`}
                            aria-expanded={isExpanded}
                            aria-controls={listId}
                            onClick={() => setExpanded(isExpanded ? null : category.path)}
                          >
                            <ChevronDown
                              className={`size-5 transition-transform ${isExpanded ? "rotate-180" : ""}`}
                              aria-hidden="true"
                            />
                          </button>
                        )}
                      </div>
                      {isExpanded && (
                        <div id={listId} className="space-y-4 bg-primary/5 px-6 py-4">
                          {category.children.map((group) => (
                            <div key={group.path}>
                              <Link
                                href={group.path}
                                className="text-sm font-bold tracking-wide text-brand uppercase"
                                onClick={close}
                              >
                                {group.name}
                              </Link>
                              {group.children.length > 0 && (
                                <ul className="mt-1 grid grid-cols-2 gap-x-4">
                                  {group.children.map((item) => (
                                    <li key={item.path}>
                                      <Link href={item.path} className="block py-1.5 text-[15px]" onClick={close}>
                                        {item.name}
                                      </Link>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          ))}
                          <Link
                            href={category.path}
                            className="block text-sm font-bold text-brand underline underline-offset-4"
                            onClick={close}
                          >
                            Shop all {category.name}
                          </Link>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </nav>
            <ul className="border-t py-2">
              {ACCOUNT_LINKS.map(({ href, label, icon: Icon }) => (
                <li key={href}>
                  <Link href={href} className="flex items-center gap-3 px-6 py-3 hover:bg-primary/5" onClick={close}>
                    <Icon className="size-5 text-brand" aria-hidden="true" />
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
            <div className="flex items-center justify-between border-t px-6 py-3">
              <span>Theme</span>
              <span className="flex p-2">
                <ThemeToggle />
              </span>
            </div>
            <AdminEditLink href={adminMenuPath()} label="Edit the menu" className="mx-6 mb-4">
              Edit menu
            </AdminEditLink>
          </div>
        </>
      )}
    </div>
  );
}

// The menu button. On its own, it stands in for the menu for the moment before the categories arrive.
export function MenuButton({
  ref,
  open = false,
  panelId,
  onClick,
}: {
  ref?: Ref<HTMLButtonElement>;
  open?: boolean;
  panelId?: string;
  onClick?: () => void;
}) {
  return (
    <button
      ref={ref}
      type="button"
      className="-ml-2 flex cursor-pointer p-2"
      aria-expanded={open}
      aria-controls={panelId}
      aria-label={open ? "Close menu" : "Open menu"}
      onClick={onClick}
    >
      {open ? <X /> : <Menu />}
    </button>
  );
}
