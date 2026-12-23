"use client";

import ErrorContent from "@/app/components/error-content";

// A shop page that failed, inside the shop's header and footer
export default function ShopError({ error, retry }: { error: unknown; retry: () => void }) {
  return <ErrorContent error={error} retry={retry} audience="shop" home={{ href: "/", label: "Go to the home page" }} />;
}
