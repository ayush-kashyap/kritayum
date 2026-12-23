"use client";

import { useEffect } from "react";
import StandaloneError from "@/app/components/standalone-error";
import "./globals.css";

// When the root layout itself fails. It replaces that layout, so it has its own <html> and <body>
// and the site's styles, and applies the saved light or dark theme as the layout's script would.
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    try {
      const theme = localStorage.getItem("theme");
      if (theme === "light" || theme === "dark") document.documentElement.classList.add(theme);
    } catch {
      // Storage blocked: the device's own setting applies
    }
  }, []);

  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <title>Something went wrong | Kritayum</title>
        <StandaloneError error={error} retry={retry} />
      </body>
    </html>
  );
}
