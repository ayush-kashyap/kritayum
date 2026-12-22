// An Indian mobile number field with +91 shown in front. Customers type the 10 digits; the
// server stores the number as +91XXXXXXXXXX however it was typed.
export default function PhoneInput({ id, value, onChange, invalid, describedBy, autoComplete = "tel-national" }: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  describedBy?: string;
  autoComplete?: string;
}) {
  return (
    <div
      className={`mt-1.5 flex h-12 items-center rounded-xl border focus-within:border-primary focus-within:ring-2 focus-within:ring-ring/60 ${
        invalid ? "border-destructive" : "border-primary/50"
      }`}
    >
      <span className="pr-2 pl-4 text-muted-foreground select-none" aria-hidden="true">
        +91
      </span>
      <input
        id={id}
        type="tel"
        inputMode="numeric"
        autoComplete={autoComplete}
        placeholder="98765 43210"
        // Room for pasted numbers like "+91-98765-43210", which the server tidies up
        maxLength={20}
        className="h-full min-w-0 flex-1 rounded-r-xl bg-transparent pr-4 text-base text-foreground placeholder:text-muted-foreground focus:outline-none"
        value={value}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

// "+919876543210" as the "98765 43210" customers type into the field
export function phoneForInput(phone: string | null | undefined) {
  const match = phone?.match(/^\+91(\d{5})(\d{5})$/);
  return match ? `${match[1]} ${match[2]}` : (phone ?? "");
}
