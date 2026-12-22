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

const nextConfig: NextConfig = {
  /* config options here */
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
