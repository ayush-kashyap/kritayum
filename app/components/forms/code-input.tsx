"use client";

import { ClipboardPaste } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { textButtonClass } from "./styles";

export const CODE_LENGTH = 6;

export function onlyDigits(text: string, length = CODE_LENGTH) {
  return text.replace(/\D/g, "").slice(0, length);
}

// A copied code: six digits in all, so "123 456" or the email's subject line work, a phone number doesn't
function codeIn(text: string) {
  const digits = text.replace(/\D/g, "");
  return digits.length === CODE_LENGTH && text.length <= 200 ? digits : null;
}

async function readClipboard() {
  try {
    return await navigator.clipboard.readText();
  } catch {
    return null;
  }
}

// Whether the browser may already read the clipboard without asking (Chrome, once allowed)
async function clipboardAllowed() {
  try {
    return (await navigator.permissions.query({ name: "clipboard-read" as PermissionName })).state === "granted";
  } catch {
    return false;
  }
}

const noSubscription = () => () => {};

type CodeInputProps = {
  id: string;
  value: string;
  onChange: (value: string) => void;
  invalid: boolean;
  readOnly: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  describedBy?: string;
  autoFocus?: boolean;
};

// One real input sits invisibly over six boxes, so typing, deleting, pasting and the phone's
// "fill in code from email" suggestion all work the way they do in a normal text field
export default function CodeInput({
  id,
  value,
  onChange,
  invalid,
  readOnly,
  inputRef,
  describedBy,
  autoFocus = true,
}: CodeInputProps) {
  const [focused, setFocused] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const current = Math.min(value.length, CODE_LENGTH - 1);
  const canPaste = useSyncExternalStore(noSubscription, () => typeof navigator.clipboard?.readText === "function", () => false);

  // Coming back from the email app with the code copied fills it in, where the browser allows
  // reading the clipboard. Whatever was copied before the code step opened is left alone, so an
  // old code isn't tried, and each code is tried once.
  const seen = useRef<Set<string>>(new Set());
  const latest = useRef({ value, readOnly, onChange });
  useEffect(() => {
    latest.current = { value, readOnly, onChange };
  });
  useEffect(() => {
    let active = true;
    async function read(remember: boolean) {
      if (document.visibilityState !== "visible" || !(await clipboardAllowed())) return;
      const found = codeIn((await readClipboard()) ?? "");
      if (!found || !active) return;
      const { value: shown, readOnly: busy, onChange: fill } = latest.current;
      if (remember || seen.current.has(found)) return void seen.current.add(found);
      seen.current.add(found);
      if (!busy && shown !== found) fill(found);
    }
    void read(true);
    const onReturn = () => void read(false);
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      active = false;
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, []);

  async function paste() {
    const text = await readClipboard();
    const found = text === null ? null : codeIn(text);
    if (found) {
      setNote(null);
      seen.current.add(found);
      onChange(found);
    } else {
      setNote(
        text === null
          ? "Your browser didn't allow it. Press and hold the boxes, then Paste."
          : "Copy the 6-digit code from the email first.",
      );
      inputRef.current?.focus();
    }
  }

  // Digits are always added or removed at the end, like the boxes show
  function keepCaretAtEnd(input: HTMLInputElement) {
    const end = input.value.length;
    if (input.selectionStart === input.selectionEnd && input.selectionStart !== end) {
      input.setSelectionRange(end, end);
    }
  }

  return (
    <div>
      <div className="relative">
        <div aria-hidden="true" className="grid grid-cols-6 gap-2 sm:gap-3">
          {Array.from({ length: CODE_LENGTH }, (_, index) => {
            const digit = value[index];
            const isCurrent = focused && index === current;
            const border = invalid
              ? `border-destructive ${isCurrent ? "ring-4 ring-destructive/20" : ""}`
              : isCurrent
                ? "border-primary ring-4 ring-ring/35"
                : digit
                  ? "border-primary"
                  : "border-primary/40";
            return (
              <div
                key={index}
                className={`flex aspect-5/6 items-center justify-center rounded-xl border-2 bg-card text-3xl font-bold text-foreground ${border}`}
              >
                {digit ??
                  (isCurrent && !readOnly && (
                    <span className="h-8 w-0.5 bg-foreground motion-safe:animate-caret-blink" />
                  ))}
              </div>
            );
          })}
        </div>
        <label htmlFor={id} className="sr-only">
          6-digit code
        </label>
        <input
          ref={inputRef}
          id={id}
          // 16px text stops iPhones zooming in when the field is tapped
          className="absolute inset-0 h-full w-full cursor-text text-base opacity-0"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus={autoFocus}
          spellCheck={false}
          readOnly={readOnly}
          value={value}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          onChange={(event) => onChange(onlyDigits(event.target.value))}
          onPaste={(event) => {
            // Pasting "123 456" or a whole sentence from the email still finds the code
            event.preventDefault();
            const digits = onlyDigits(event.clipboardData.getData("text"));
            if (!readOnly && digits) onChange(digits);
          }}
          onFocus={(event) => {
            setFocused(true);
            keepCaretAtEnd(event.currentTarget);
          }}
          onBlur={() => setFocused(false)}
          onSelect={(event) => keepCaretAtEnd(event.currentTarget)}
        />
      </div>
      {canPaste && (
        <div className="mt-3 flex flex-col items-end gap-1 text-sm">
          <button
            type="button"
            className={`${textButtonClass} inline-flex items-center gap-1.5`}
            disabled={readOnly}
            onClick={() => void paste()}
          >
            <ClipboardPaste className="size-4" aria-hidden="true" />
            Paste code
          </button>
          <p role="status" className="text-right text-muted-foreground">
            {note}
          </p>
        </div>
      )}
    </div>
  );
}
