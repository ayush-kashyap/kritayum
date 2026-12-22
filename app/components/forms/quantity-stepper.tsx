import { Minus, Plus } from "lucide-react";
import { MAX_QUANTITY } from "@/app/lib/cart-rules";

const SIZES = {
  // As tall as the shop's other fields and buttons
  md: { box: "h-12 rounded-xl", button: "w-11", icon: "size-4", value: "min-w-10 text-base" },
  // For tight rows, like a cart item's beside its size
  sm: { box: "h-9 rounded-lg", button: "w-9", icon: "size-3.5", value: "min-w-8 text-sm" },
};

// The focus ring is drawn inside the button, as the box's rounded corners clip anything outside it
const buttonClass =
  "flex shrink-0 cursor-pointer items-center justify-center text-brand hover:bg-primary/10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-disabled:cursor-not-allowed aria-disabled:text-brand/30 aria-disabled:hover:bg-transparent";

// How many of something, with − and + either side of the number, as shops usually have it. Used
// wherever a quantity is chosen, so it looks and works the same everywhere. Screen readers hear the
// new number each time it changes.
//
// The buttons are never actually disabled, only marked so (aria-disabled), because a disabled
// button loses the keyboard's focus: pressing − down to 1 would otherwise drop it to the page.
export default function QuantityStepper({
  value,
  onChange,
  label,
  min = 1,
  max = MAX_QUANTITY,
  disabled = false,
  size = "md",
  className = "",
}: {
  value: number;
  onChange: (value: number) => void;
  // What's being counted, like "Quantity" or "Quantity of Silk Kurta", for screen readers
  label: string;
  min?: number;
  max?: number;
  // While a change is being saved, say
  disabled?: boolean;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const look = SIZES[size];
  const canLower = !disabled && value > min;
  const canRaise = !disabled && value < max;
  const what = label.charAt(0).toLowerCase() + label.slice(1);

  return (
    <div
      role="group"
      aria-label={label}
      className={`inline-flex items-stretch overflow-hidden border border-primary/50 bg-transparent ${look.box} ${
        disabled ? "opacity-60" : ""
      } ${className}`}
    >
      <button
        type="button"
        aria-disabled={!canLower}
        onClick={() => canLower && onChange(value - 1)}
        className={`${buttonClass} ${look.button} rounded-s-[inherit]`}
      >
        <Minus className={look.icon} aria-hidden="true" />
        <span className="sr-only">Decrease {what}</span>
      </button>
      <output
        aria-live="polite"
        className={`flex items-center justify-center border-x border-primary/20 px-1 font-bold text-foreground tabular-nums ${look.value}`}
      >
        {value}
      </output>
      <button
        type="button"
        aria-disabled={!canRaise}
        onClick={() => canRaise && onChange(value + 1)}
        className={`${buttonClass} ${look.button} rounded-e-[inherit]`}
      >
        <Plus className={look.icon} aria-hidden="true" />
        <span className="sr-only">Increase {what}</span>
      </button>
    </div>
  );
}
