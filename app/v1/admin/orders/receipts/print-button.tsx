"use client";

import { Printer } from "lucide-react";
import { primaryButtonClass } from "@/app/components/forms/styles";

export default function PrintButton({ label }: { label: string }) {
  return (
    <button type="button" className={primaryButtonClass} onClick={() => window.print()}>
      <Printer className="size-4" aria-hidden="true" />
      {label}
    </button>
  );
}
