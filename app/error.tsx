"use client";

import StandaloneError from "@/app/components/standalone-error";

// A page outside the shop and the admin panel that failed, like sign-in, or the shop's header and
// footer themselves. The shop and the admin panel have their own (inside their frames).
export default function RootError({ error, retry }: { error: unknown; retry: () => void }) {
  return <StandaloneError error={error} retry={retry} />;
}
