"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, LogOut, Package, Store, User, UserRound } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState, type FocusEvent, type PointerEvent } from "react";
import { loginPathFor } from "@/app/lib/return-path";
import { signOut } from "@/app/lib/sign-out";

// The signed-in customer, or null when signed out. name is null when the session
// couldn't be checked because the database is down. isAdmin adds the admin panel to the menu, and
// role (such as "Manager") shows their role on the team.
export type HeaderAccount = { name: string | null; email: string | null; isAdmin: boolean; role?: string | null } | null;

// Time to move the mouse from the icon onto the menu before it closes
const CLOSE_DELAY_MS = 200;

const itemClass =
  "flex w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-left hover:bg-primary/5 focus-visible:bg-primary/5 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60";

// Profile icon in the header. Hovering with a mouse opens the menu; a click or tap opens it and
// keeps it open until the customer clicks elsewhere or presses Escape. inAdmin: the admin panel's
// header, where the menu has the way back to the shop.
export default function AccountMenu({ account, inAdmin = false }: { account: HeaderAccount; inAdmin?: boolean }) {
  const pathname = usePathname();
  const panelId = useId();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const closeTimer = useRef<number | undefined>(undefined);
  // Opened by a click or tap rather than a passing mouse, so moving the mouse away doesn't close it
  const pinned = useRef(false);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = useCallback(() => {
    window.clearTimeout(closeTimer.current);
    pinned.current = false;
    setOpen(false);
    setError(null);
  }, []);

  useEffect(() => {
    if (!open) return;
    const closeOnOutsidePress = (event: globalThis.PointerEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) close();
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Keyboard users go back to the icon instead of losing their place on the page
      if (wrapperRef.current?.contains(document.activeElement)) buttonRef.current?.focus();
      close();
    };
    document.addEventListener("pointerdown", closeOnOutsidePress);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePress);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open, close]);

  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  function onPointerEnter(event: PointerEvent) {
    // Touch screens have no hover: a tap on the icon opens the menu instead
    if (event.pointerType !== "mouse") return;
    window.clearTimeout(closeTimer.current);
    setOpen(true);
  }

  function onPointerLeave(event: PointerEvent) {
    if (event.pointerType !== "mouse" || pinned.current) return;
    closeTimer.current = window.setTimeout(close, CLOSE_DELAY_MS);
  }

  function onButtonClick() {
    window.clearTimeout(closeTimer.current);
    // A click on a menu the mouse just opened keeps it open rather than closing it again
    if (open && !pinned.current) {
      pinned.current = true;
      return;
    }
    if (open) {
      close();
    } else {
      pinned.current = true;
      setOpen(true);
    }
  }

  // Tabbing past the last item closes the menu
  function onBlur(event: FocusEvent) {
    if (!wrapperRef.current?.contains(event.relatedTarget as Node | null)) close();
  }

  async function onSignOut() {
    setBusy(true);
    setError(null);
    const failure = await signOut();
    if (!failure) {
      // A full page load, so every part of the site shows the customer as signed out.
      // Account and admin pages need someone signed in, so those go to the home page instead.
      if (pathname.startsWith("/account") || pathname.startsWith("/v1/admin")) window.location.replace("/");
      else window.location.reload();
      return;
    }
    setError(failure);
    setBusy(false);
  }

  return (
    <div
      ref={wrapperRef}
      className="relative"
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      onBlur={onBlur}
    >
      <button
        ref={buttonRef}
        type="button"
        className="flex cursor-pointer p-2"
        aria-label={account ? "Your account" : "Sign in or sign up"}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onButtonClick}
      >
        <User />
      </button>

      {open && (
        // The top padding bridges the gap to the icon, so the mouse can cross it without closing the menu
        <div id={panelId} className="absolute top-full right-0 z-50 pt-1">
          {/* Focusable, so clicking its text doesn't count as leaving the menu */}
          <div
            tabIndex={-1}
            className="w-64 overflow-hidden rounded-xl border bg-card text-card-foreground shadow-lg outline-none"
          >
            {account ? (
              <>
                <div className="border-b px-4 py-3">
                  {account.name ? (
                    <>
                      <p className="text-sm text-muted-foreground">Hello,</p>
                      <p className="truncate text-lg font-bold text-brand">{account.name}</p>
                      {account.email && (
                        <p className="truncate text-sm text-muted-foreground">{account.email}</p>
                      )}
                    </>
                  ) : (
                    <p className="font-bold text-brand">You&apos;re signed in</p>
                  )}
                  {account.role && (
                    <p className="mt-2 text-xs font-bold tracking-wider text-brand uppercase">
                      <span className="sr-only">Role: </span>
                      {account.role}
                    </p>
                  )}
                </div>
                <div className="py-1">
                  {inAdmin ? (
                    <Link href="/" prefetch={false} className={itemClass} onClick={close}>
                      <Store className="size-4.5 shrink-0" aria-hidden="true" />
                      View shop
                    </Link>
                  ) : (
                    <Link href="/account" prefetch={false} className={itemClass} onClick={close}>
                      <UserRound className="size-4.5 shrink-0" aria-hidden="true" />
                      Your account
                    </Link>
                  )}
                  <Link href="/account/orders" prefetch={false} className={itemClass} onClick={close}>
                    <Package className="size-4.5 shrink-0" aria-hidden="true" />
                    My orders
                  </Link>
                  {account.isAdmin && !inAdmin && (
                    <Link href="/v1/admin" prefetch={false} className={itemClass} onClick={close}>
                      <LayoutDashboard className="size-4.5 shrink-0" aria-hidden="true" />
                      Admin panel
                    </Link>
                  )}
                  <button
                    type="button"
                    className={itemClass}
                    disabled={busy}
                    onClick={() => void onSignOut()}
                  >
                    <LogOut className="size-4.5 shrink-0" aria-hidden="true" />
                    {busy ? "Signing out…" : "Sign out"}
                  </button>
                  {error && (
                    <p role="alert" className="px-4 pt-1 pb-2 text-sm text-destructive">
                      {error}
                    </p>
                  )}
                </div>
              </>
            ) : (
              <div className="p-3">
                <Link
                  // Sign-in brings the customer back to this page afterwards
                  href={loginPathFor(pathname)}
                  prefetch={false}
                  className="flex w-full items-center justify-center rounded-lg bg-primary px-4 py-2.5 font-bold text-primary-foreground hover:opacity-90 focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none"
                  onClick={close}
                >
                  Sign in / Sign up
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
