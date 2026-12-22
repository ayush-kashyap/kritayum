import { LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";
import { primaryButtonClass } from "./styles";

// Shows a spinner and busyLabel while the form is being sent
export default function SubmitButton({ busy, busyLabel, disabled, className = primaryButtonClass, children }: {
  busy: boolean;
  busyLabel: string;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button type="submit" className={className} disabled={busy || disabled}>
      {busy && <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />}
      {busy ? busyLabel : children}
    </button>
  );
}
