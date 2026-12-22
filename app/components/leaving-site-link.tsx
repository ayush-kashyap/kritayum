"use client";

import { useEffect, useId, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ExternalLink, X } from "lucide-react";
import { primaryButtonClass, secondaryButtonClass } from "./forms/styles";

// A link to another website that says so first: a click (or a middle click) opens a window naming the
// site, and "Continue" opens it in a new tab. It stays a real link, so it works before the page's
// JavaScript loads and search engines follow it.
export default function LeavingSiteLink({ href, about, className, children }: {
  href: string;
  // What the site is, after its name: "the portfolio of …"
  about: string;
  className?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ask = (event: MouseEvent) => {
    event.preventDefault();
    setOpen(true);
  };
  return (
    <>
      <a
        href={href}
        target="_blank"
        rel="noopener"
        aria-haspopup="dialog"
        className={className}
        onClick={ask}
        onAuxClick={(event) => {
          if (event.button === 1) ask(event);
        }}
      >
        {children}
      </a>
      {/* On <body>, as a dialog can't sit inside the paragraph the link is in */}
      {open && createPortal(<LeavingDialog href={href} about={about} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

function LeavingDialog({ href, about, onClose }: { href: string; about: string; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const continueRef = useRef<HTMLAnchorElement>(null);
  const id = useId();
  const host = new URL(href).host;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    // Enter again goes on, as the link was what they chose
    continueRef.current?.focus();
  }, []);

  const close = () => dialogRef.current?.close();
  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-text`}
      onClose={onClose}
      className="m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-md overflow-y-auto overscroll-contain rounded-2xl border bg-background p-0 font-serif text-foreground shadow-xl backdrop:bg-black/50"
    >
      <div className="flex items-center justify-between gap-4 border-b px-5 py-4 sm:px-6">
        <h2 id={`${id}-title`} className="text-xl font-bold text-brand">
          You&apos;re leaving Kritayum
        </h2>
        <button type="button" className="-mr-2 flex cursor-pointer rounded-full p-2 hover:bg-primary/5" aria-label="Close" onClick={close}>
          <X aria-hidden="true" />
        </button>
      </div>
      <div id={`${id}-text`} className="space-y-2 px-5 py-5 sm:px-6">
        <p>
          This link opens <span className="font-bold">{host}</span>, {about}. It&apos;s separate from Kritayum.
        </p>
        <p className="text-sm text-muted-foreground">It opens in a new tab, so you won&apos;t lose your place here.</p>
      </div>
      <div className="flex flex-col-reverse gap-3 border-t px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
        <button type="button" className={secondaryButtonClass} onClick={close}>
          Stay on Kritayum
        </button>
        <a ref={continueRef} href={href} target="_blank" rel="noopener" className={primaryButtonClass} onClick={close}>
          Continue to {host}
          <ExternalLink className="size-4" aria-hidden="true" />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </div>
    </dialog>
  );
}
