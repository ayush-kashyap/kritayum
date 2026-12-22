import { ChevronDown } from "lucide-react";
import type { ComponentProps } from "react";
import { selectClass } from "./styles";

// A dropdown that matches the text boxes. The browser's own arrow sits against the border whatever
// the padding, so it's hidden and drawn here instead, set in like the text.
export default function Select({ className, ...props }: ComponentProps<"select">) {
  return (
    <div className="relative mt-1.5">
      <select {...props} className={`peer ${selectClass}${className ? ` ${className}` : ""}`} />
      <ChevronDown
        className="pointer-events-none absolute top-1/2 right-4 size-5 -translate-y-1/2 text-muted-foreground peer-disabled:opacity-60"
        aria-hidden="true"
      />
    </div>
  );
}
