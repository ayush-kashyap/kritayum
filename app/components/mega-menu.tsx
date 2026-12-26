"use client";

import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState, type FocusEvent, type MouseEvent, type PointerEvent } from "react";
import { adminMenuPath } from "@/app/lib/admin-links";
import type { MenuCategory } from "@/app/lib/category-tree";
import { AdminEditLink, useCanEdit } from "./admin-edit";

// A mouse passing over the menu on its way elsewhere doesn't open it
const OPEN_DELAY_MS = 120;
// Moving to another top item swaps the drop-down after this, unless the mouse carries on into the
// open one first, as it does when heading for a column on the far side
const SWITCH_DELAY_MS = 100;
// Time to move the mouse from the menu into the drop-down before it closes
const CLOSE_DELAY_MS = 200;

// The menu under the header on wide screens. Each top item with categories under it opens a
// drop-down of them when the mouse rests on it, or when its arrow is clicked or tapped.
export default function MegaMenu({ categories }: { categories: MenuCategory[] }) {
  const baseId = useId();
  const navRef = useRef<HTMLElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const arrows = useRef(new Map<string, HTMLButtonElement>());
  // Opened by a click or tap rather than a passing mouse, so moving the mouse away doesn't close it
  const pinned = useRef(false);
  // The path of the top item whose drop-down is open
  const [open, setOpen] = useState<string | null>(null);
  // The menu strip makes room for its Edit menu button
  const isAdmin = useCanEdit("menu");

  const stopTimer = () => window.clearTimeout(timer.current);
  const close = () => {
    stopTimer();
    pinned.current = false;
    setOpen(null);
  };

  useEffect(() => () => window.clearTimeout(timer.current), []);

  // Escape closes it and puts the focus back on its arrow; a click or tap elsewhere closes it
  useEffect(() => {
    if (!open) return;
    const shut = () => {
      window.clearTimeout(timer.current);
      pinned.current = false;
      setOpen(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      arrows.current.get(open)?.focus();
      shut();
    };
    const onPointerDown = (event: globalThis.PointerEvent) => {
      if (!navRef.current?.contains(event.target as Node)) shut();
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  function onItemPointerEnter(event: PointerEvent, category: MenuCategory) {
    if (event.pointerType !== "mouse" || pinned.current) return;
    stopTimer();
    const next = category.children.length > 0 ? category.path : null;
    if (next === open) return;
    timer.current = window.setTimeout(() => setOpen(next), open ? (next ? SWITCH_DELAY_MS : CLOSE_DELAY_MS) : OPEN_DELAY_MS);
  }

  function onNavPointerLeave(event: PointerEvent) {
    if (event.pointerType !== "mouse" || pinned.current) return;
    stopTimer();
    timer.current = window.setTimeout(close, CLOSE_DELAY_MS);
  }

  function onArrowClick(path: string) {
    stopTimer();
    // A drop-down the mouse just opened stays open and is kept open; otherwise the arrow switches it
    if (open === path && !pinned.current) {
      pinned.current = true;
      return;
    }
    pinned.current = open !== path;
    setOpen(open === path ? null : path);
  }

  // Following one of the menu's links closes the drop-down
  function onClick(event: MouseEvent) {
    if ((event.target as Element).closest("a")) close();
  }

  return (
    <nav
      ref={navRef}
      aria-label="Main"
      className="relative hidden bg-nav font-bold whitespace-nowrap text-nav-foreground lg:block"
      onPointerLeave={onNavPointerLeave}
      onClick={onClick}
    >
      {/* Room each side for an admin's Edit menu button, so a longer menu can't run under it */}
      <ul className={`flex justify-center ${isAdmin ? "px-36" : "px-4"}`}>
        {categories.map((category, index) => {
          const isOpen = open === category.path;
          const panelId = `${baseId}-${index}`;
          const hasPanel = category.children.length > 0;
          return (
            <li
              key={category.path}
              // The top border only balances the bottom one, so the names sit in the middle
              className={`flex border-y-2 border-transparent ${isOpen ? "border-b-nav-accent bg-nav-foreground/10" : "hover:bg-nav-foreground/10"}`}
              onPointerEnter={(event) => onItemPointerEnter(event, category)}
              // Tabbing on past the drop-down, or anywhere else, closes it
              onBlur={(event: FocusEvent) => {
                if (isOpen && !event.currentTarget.contains(event.relatedTarget as Node | null)) close();
              }}
            >
              <Link href={category.path} className={`py-2.5 pl-2.5 xl:pl-4 ${hasPanel ? "pr-1" : "pr-2.5 xl:pr-4"}`}>
                {category.name}
              </Link>
              {hasPanel && (
                <>
                  <button
                    ref={(button) => {
                      if (button) arrows.current.set(category.path, button);
                      else arrows.current.delete(category.path);
                    }}
                    type="button"
                    className="flex cursor-pointer items-center pr-2.5 pl-0.5 xl:pr-4"
                    aria-label={`${category.name} categories`}
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => onArrowClick(category.path)}
                  >
                    <ChevronDown className={`size-4 transition-transform ${isOpen ? "rotate-180" : ""}`} aria-hidden="true" />
                  </button>
                  {/* In the list item, so tabbing goes from the arrow into the drop-down. Placed
                      against the whole menu, so it spans the page. */}
                  {isOpen && (
                    <div
                      id={panelId}
                      // Focusable, so clicking its text doesn't count as leaving it
                      tabIndex={-1}
                      className="absolute inset-x-0 top-full z-40 border-b bg-card font-normal whitespace-normal text-card-foreground shadow-lg outline-none"
                      onPointerEnter={stopTimer}
                    >
                      <div className="mx-auto flex max-w-6xl flex-wrap justify-center gap-x-12 gap-y-8 px-8 pt-6 pb-7">
                        {category.children.map((group) => (
                          <div key={group.path} className="w-44">
                            <Link
                              href={group.path}
                              className="text-sm font-bold tracking-wide text-brand uppercase hover:underline"
                            >
                              {group.name}
                            </Link>
                            {group.children.length > 0 && (
                              <ul className="mt-2.5 space-y-1.5">
                                {group.children.map((item) => (
                                  <li key={item.path}>
                                    <Link
                                      href={item.path}
                                      className="text-[15px] text-foreground/80 hover:text-brand hover:underline"
                                    >
                                      {item.name}
                                    </Link>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        ))}
                      </div>
                      <div className="flex items-center justify-center gap-4 border-t py-3 text-sm">
                        <Link href={category.path} className="font-bold text-brand hover:underline">
                          Shop all {category.name}
                        </Link>
                        <AdminEditLink href={adminMenuPath(category.path)} label={`Edit ${category.name} in the menu`} />
                      </div>
                    </div>
                  )}
                </>
              )}
            </li>
          );
        })}
      </ul>
      {/* For admins, in the room the centred items leave at the strip's end */}
      <div className="absolute inset-y-0 right-4 flex items-center">
        <AdminEditLink href={adminMenuPath()} label="Edit the menu" variant="inverse">
          Edit menu
        </AdminEditLink>
      </div>
    </nav>
  );
}
