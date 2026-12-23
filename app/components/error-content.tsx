"use client";

import Link from "next/link";
import { useEffect } from "react";
import { RotateCw, TriangleAlert } from "lucide-react";
import { primaryButtonClass, secondaryButtonClass } from "@/app/components/forms/styles";
import StatusPage from "@/app/components/status-page";
import { SUPPORT_EMAIL } from "@/app/lib/site";

// What the error pages say when a page fails: try again, or go somewhere that works. Errors from the
// server come with a reference (its digest) that matches the server's logs, never the error itself.
export default function ErrorContent({ error, retry, audience, home, as = "main", fullReload = false }: {
  error: unknown;
  retry: () => void;
  audience: "shop" | "admin";
  home: { href: string; label: string };
  as?: "main" | "div";
  // A plain link, for when the app itself failed to start
  fullReload?: boolean;
}) {
  const digest = error instanceof Error && "digest" in error && typeof error.digest === "string" ? error.digest : null;

  useEffect(() => {
    // In the browser's console too, for whoever looks into it
    console.error(error);
  }, [error]);

  const homeLink = fullReload ? (
    <a href={home.href} className={secondaryButtonClass}>
      {home.label}
    </a>
  ) : (
    <Link href={home.href} className={secondaryButtonClass}>
      {home.label}
    </Link>
  );
  return (
    <StatusPage
      as={as}
      icon={TriangleAlert}
      title="Something went wrong"
      actions={
        <>
          <button type="button" className={primaryButtonClass} onClick={() => retry()}>
            <RotateCw className="size-5" aria-hidden="true" />
            Try again
          </button>
          {homeLink}
        </>
      }
    >
      {audience === "shop" ? (
        <>
          <p>This page didn&apos;t load as it should. It wasn&apos;t anything you did, so please try again.</p>
          <p className="text-sm">
            If it keeps happening, write to{" "}
            <a
              href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("A page on the site didn't load")}${
                digest ? `&body=${encodeURIComponent(`Reference: ${digest}`)}` : ""
              }`}
              className="font-bold text-brand underline underline-offset-4"
            >
              {SUPPORT_EMAIL}
            </a>
            {digest ? (
              <>
                {" "}
                and mention <span className="font-mono text-foreground">{digest}</span>.
              </>
            ) : (
              "."
            )}
          </p>
        </>
      ) : (
        <>
          <p>This page failed to load. Try again; if it keeps failing, the server&apos;s logs say why.</p>
          {digest && (
            <p className="text-sm">
              Reference in the logs: <span className="font-mono text-foreground">{digest}</span>
            </p>
          )}
        </>
      )}
    </StatusPage>
  );
}
