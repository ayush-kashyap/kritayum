// Shared looks for form fields and buttons, so sign-in and account pages match

export const labelClass = "block text-sm font-bold";

// The box text fields and dropdowns share
const fieldBox =
  "h-12 w-full rounded-xl border border-primary/50 bg-transparent text-base text-foreground focus:border-primary focus:ring-2 focus:ring-ring/60 focus:outline-none aria-invalid:border-destructive disabled:opacity-60";

export const inputClass = `mt-1.5 ${fieldBox} px-4 placeholder:text-muted-foreground`;

// A password box, with room on the right for the show/hide button
export const passwordInputClass = `${fieldBox} pr-12 pl-4 placeholder:text-muted-foreground`;

// For <Select>, which draws the arrow in the room left on the right
export const selectClass = `${fieldBox} cursor-pointer appearance-none pr-11 pl-4 disabled:cursor-not-allowed`;

export const hintClass = "mt-1.5 text-sm text-muted-foreground";

export const fieldErrorClass = "mt-1.5 text-sm text-destructive";

const buttonBase =
  "flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl px-5 text-base font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60";

export const primaryButtonClass = `${buttonBase} bg-primary text-primary-foreground hover:opacity-90`;

export const secondaryButtonClass = `${buttonBase} border border-primary/50 text-brand hover:bg-primary/5`;

export const dangerButtonClass = `${buttonBase} bg-destructive text-destructive-foreground hover:opacity-90`;

export const textButtonClass =
  "cursor-pointer text-brand underline underline-offset-4 hover:opacity-80 disabled:cursor-not-allowed disabled:no-underline disabled:opacity-60";
