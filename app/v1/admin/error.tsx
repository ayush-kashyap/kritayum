"use client";

import ErrorContent from "@/app/components/error-content";

// An admin page that failed, inside the admin panel's header and tabs
export default function AdminError({ error, retry }: { error: unknown; retry: () => void }) {
  return <ErrorContent as="div" error={error} retry={retry} audience="admin" home={{ href: "/v1/admin", label: "Back to the dashboard" }} />;
}
