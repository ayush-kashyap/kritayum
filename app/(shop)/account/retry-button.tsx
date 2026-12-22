"use client";

import { useRouter } from "next/navigation";
import { RotateCw } from "lucide-react";
import { useTransition } from "react";
import { secondaryButtonClass } from "@/app/components/forms/styles";

// Loads the page's data again without a full reload
export default function RetryButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      className={`${secondaryButtonClass} border-destructive/50 text-destructive hover:bg-destructive/5`}
      disabled={pending}
      onClick={() => startTransition(() => router.refresh())}
    >
      <RotateCw className={`size-4 ${pending ? "motion-safe:animate-spin" : ""}`} aria-hidden="true" />
      {pending ? "Trying again…" : "Try again"}
    </button>
  );
}
