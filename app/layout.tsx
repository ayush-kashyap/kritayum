import type { Metadata } from "next";
import { Geist_Mono } from "next/font/google";
import localFont from "next/font/local";
import { configuredOrigin, OPEN_GRAPH } from "@/app/lib/seo";
import "./globals.css";

// Self-hosted so every device, including Android, gets the same serif font
const pagella = localFont({
  src: [
    { path: "./fonts/pagella-web-subset-regular.woff2", weight: "400", style: "normal" },
    { path: "./fonts/pagella-web-subset-bold.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-pagella",
  adjustFontFallback: "Times New Roman",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const origin = configuredOrigin();

// For pages that don't set their own. Addresses in metadata, like canonical links and the shared
// picture, are made full with the site's address (SITE_URL); without it Next.js uses its own guess.
export const metadata: Metadata = {
  ...(origin ? { metadataBase: new URL(origin) } : {}),
  title: "Kritayum",
  description:
    "Shop clothing online in India at Kritayum, from everyday wear to custom printed T-shirts and apparel made on demand with your own design.",
  openGraph: OPEN_GRAPH,
  // Link previews on X show the picture large. Its title, description and picture come from openGraph.
  twitter: { card: "summary_large_image" },
};

// Applies the saved theme before the first paint so the page doesn't flash
const themeScript = `(function(){try{var t=localStorage.getItem("theme");if(t==="light"||t==="dark")document.documentElement.classList.add(t)}catch(e){}})()`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${pagella.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
