"use client";

import type { InputHTMLAttributes } from "react";

// A date field whose calendar opens wherever the box is clicked. Chrome on its own only opens
// it from the small calendar icon. Typing the date with the keyboard still works.
export default function DateInput({ onClick, className = "", ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  return (
    <input
      {...props}
      type="date"
      className={`${className} cursor-pointer`}
      onClick={(event) => {
        onClick?.(event);
        const input = event.currentTarget;
        if (input.disabled || input.readOnly) return;
        try {
          input.showPicker();
        } catch {
          // Older browsers without showPicker still open the calendar from the icon
        }
      }}
    />
  );
}
