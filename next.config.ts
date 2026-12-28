import type { NextConfig } from "next";

// The R2 bucket's public address, which product photos are shown from (read from .env.local)
const r2PublicUrl = process.env.NEXT_PUBLIC_R2_PUBLIC_URL?.trim().replace(/\/+$/, "");
function r2PhotoPattern() {
  if (!r2PublicUrl) return [];
  try {
    return [new URL(`${r2PublicUrl}/**`)];
  } catch {
    throw new Error("NEXT_PUBLIC_R2_PUBLIC_URL must be a full address, like https://images.example.com");
  }
}

// Razorpay's payment window: checkout.js comes from checkout.razorpay.com and opens a frame from
// api.razorpay.com on the checkout page
const RAZORPAY = ["https://checkout.razorpay.com", "https://api.razorpay.com"];
// The same, as Permissions-Policy writes origins
const RAZORPAY_QUOTED = RAZORPAY.map((origin) => `"${origin}"`).join(" ");

// Sent with every page, file and API answer
const SECURITY_HEADERS = [
  // HTTPS only, for two years. Not for subdomains, which may be set up elsewhere (like email link tracking).
  { key: "Strict-Transport-Security", value: "max-age=63072000" },
  // No other website can show the site in a frame (clickjacking). The admin panel's email preview is
  // a srcdoc frame, which these don't cover. Forms post only to the site, or to Razorpay should its
  // window post from the page. No script-src: Next.js's inline scripts would need nonces.
  { key: "X-Frame-Options", value: "DENY" },
  {
    key: "Content-Security-Policy",
    value: `frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self' ${RAZORPAY.join(" ")}`,
  },
  // Files are only read as the type the site says they are
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Other websites see only "kritayum.in", never the page's address. A page's own referrer setting wins.
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Only what the site uses, for its own pages: location ("Use current location" for an address),
  // the clipboard (copying links and codes, pasting codes) and sharing a product. Razorpay's frame
  // may pay and copy too. Nothing may use the camera, microphone or screen.
  {
    key: "Permissions-Policy",
    value: [
      "camera=()",
      "microphone=()",
      "display-capture=()",
      "usb=()",
      "browsing-topics=()",
      "geolocation=(self)",
      "web-share=(self)",
      "clipboard-read=(self)",
      `clipboard-write=(self ${RAZORPAY_QUOTED})`,
      `payment=(self ${RAZORPAY_QUOTED})`,
    ].join(", "),
  },
];

const nextConfig: NextConfig = {
  /* config options here */
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
  experimental: {
    agentFeedback: true,
    agentUpgrade: "security",
  },
  cacheComponents: true,
  images: {
    // Product photos, from the shop's R2 bucket only. Keep in step with fromPhotoOrigin in
    // app/lib/product-view.ts.
    remotePatterns: r2PhotoPattern(),
  },
  // Read at run time by app/lib/pin-codes.ts, so not found by tracing on its own
  outputFileTracingIncludes: {
    "/api/pin-codes": ["./data/pin-codes.json.gz"],
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
