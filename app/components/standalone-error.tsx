"use client";

import Image from "next/image";
import logo from "@/app/assets/logo.svg";
import logoCream from "@/app/assets/logo_cream.svg";
import ErrorContent from "@/app/components/error-content";

// The error page when there's no shop header around it: the sign-in page, or the site's own frame
// failing. The logo and the links reload the page in full, which starts the app afresh.
export default function StandaloneError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <div className="flex flex-1 flex-col bg-background font-serif text-foreground">
      <header className="flex justify-center border-b bg-card px-4 py-3">
        {/* A full page load on purpose: the app failed, so it starts afresh rather than navigating inside it */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className="rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
          <Image className="h-10 w-auto dark:hidden" src={logo} alt="Kritayum" priority />
          <Image className="hidden h-10 w-auto dark:block" src={logoCream} alt="Kritayum" priority />
        </a>
      </header>
      <ErrorContent error={error} retry={retry} audience="shop" home={{ href: "/", label: "Go to the home page" }} fullReload />
    </div>
  );
}
