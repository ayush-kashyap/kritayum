import { fieldErrorClass, labelClass } from "./styles";

export type Gender = "male" | "female" | "other";

const GENDER_OPTIONS: { value: Gender; label: string }[] = [
  { value: "male", label: "Male" },
  { value: "female", label: "Female" },
  { value: "other", label: "Other" },
];

// Three side-by-side choices. Real radio buttons underneath, so arrow keys and screen readers work.
export default function GenderField({ idPrefix, value, onChange, error, className = "" }: {
  idPrefix: string;
  value: Gender | "";
  onChange: (value: Gender) => void;
  error?: string;
  className?: string;
}) {
  const errorId = `${idPrefix}-gender-error`;
  return (
    <>
      <fieldset className={className} aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined}>
        <legend className={labelClass}>Gender</legend>
        <div className="mt-1.5 grid grid-cols-3 gap-2">
          {GENDER_OPTIONS.map((option) => (
            <label
              key={option.value}
              className={`flex h-12 cursor-pointer items-center justify-center rounded-xl border text-base ring-offset-2 ring-offset-background has-checked:border-primary has-checked:bg-primary has-checked:font-bold has-checked:text-primary-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring ${
                error ? "border-destructive" : "border-primary/50"
              }`}
            >
              <input
                type="radio"
                name={`${idPrefix}-gender`}
                value={option.value}
                className="sr-only"
                checked={value === option.value}
                onChange={() => onChange(option.value)}
              />
              {option.label}
            </label>
          ))}
        </div>
      </fieldset>
      {error && (
        <p id={errorId} className={fieldErrorClass}>
          {error}
        </p>
      )}
    </>
  );
}
