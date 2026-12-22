"use client";

import { Bold, Heading2, Italic, List, ListOrdered, type LucideIcon } from "lucide-react";
import { Fragment, useLayoutEffect, useRef, type KeyboardEvent } from "react";
import FormattedDescription from "@/app/components/formatted-description";
import { continueList, toggleInline, toggleLineStyle, type Edit } from "./description-edits";

type Tool = { label: string; icon: LucideIcon; key?: string; make: (edit: Edit) => Edit };

// In two groups: formatting inside a line, then formatting whole lines
const TOOLS: Tool[][] = [
  [
    { label: "Bold", icon: Bold, key: "b", make: (edit) => toggleInline(edit, "**") },
    { label: "Italic", icon: Italic, key: "i", make: (edit) => toggleInline(edit, "_") },
  ],
  [
    { label: "Subheading", icon: Heading2, make: (edit) => toggleLineStyle(edit, "heading") },
    { label: "Bulleted list", icon: List, make: (edit) => toggleLineStyle(edit, "bullets") },
    { label: "Numbered list", icon: ListOrdered, make: (edit) => toggleLineStyle(edit, "numbers") },
  ],
];

const toolClass =
  "flex size-9 cursor-pointer items-center justify-center rounded-lg text-brand hover:bg-primary/10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring";

// The product description's text box, with buttons (and Ctrl/⌘+B and I) that write the formatting
// marks, lists that carry on when Enter is pressed, and a preview of what customers will see.
export default function DescriptionEditor({ id, value, onChange, maxLength, placeholder, invalid, describedBy }: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  placeholder?: string;
  invalid?: boolean;
  describedBy?: string;
}) {
  const area = useRef<HTMLTextAreaElement>(null);
  // What to select once a change the browser couldn't type in itself shows in the box
  const pendingSelection = useRef<[number, number] | null>(null);

  useLayoutEffect(() => {
    if (!area.current || !pendingSelection.current) return;
    area.current.setSelectionRange(...pendingSelection.current);
    pendingSelection.current = null;
  }, [value]);

  // Makes a change to the text and its selection. False when there was nothing to change.
  function apply(make: (edit: Edit) => Edit | null) {
    const textarea = area.current;
    if (!textarea) return false;
    const old = textarea.value;
    const edit = make({ value: old, start: textarea.selectionStart, end: textarea.selectionEnd });
    if (!edit) return false;
    textarea.focus();
    if (edit.value !== old) {
      // No room for the marks: left as it is, and the counter under the box says why
      if (edit.value.length > maxLength) return true;
      // Only the part that changes is replaced, so the rest isn't touched
      let head = 0;
      while (head < old.length && head < edit.value.length && old[head] === edit.value[head]) head++;
      let tail = 0;
      while (
        tail < old.length - head &&
        tail < edit.value.length - head &&
        old[old.length - 1 - tail] === edit.value[edit.value.length - 1 - tail]
      ) {
        tail++;
      }
      const insert = edit.value.slice(head, edit.value.length - tail);
      textarea.setSelectionRange(head, old.length - tail);
      // Typed in through the browser, so Ctrl/⌘+Z undoes it like anything typed. execCommand is old,
      // but it's still the only way to add to a text box's undo history.
      const typed = insert ? document.execCommand("insertText", false, insert) : document.execCommand("delete");
      if (!typed || textarea.value !== edit.value) {
        pendingSelection.current = [edit.start, edit.end];
        onChange(edit.value);
        return true;
      }
    }
    textarea.setSelectionRange(edit.start, edit.end);
    return true;
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Not while an input method (as for Hindi) is still putting a word together
    if (event.nativeEvent.isComposing) return;
    if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey) {
      const tool = TOOLS.flat().find(({ key }) => key === event.key.toLowerCase());
      if (!tool) return;
      // Ctrl+B would otherwise open the bookmarks in some browsers
      event.preventDefault();
      apply(tool.make);
      return;
    }
    if (event.key === "Enter" && !event.shiftKey && !event.metaKey && !event.ctrlKey && !event.altKey) {
      if (apply(continueList)) event.preventDefault();
    }
  }

  return (
    // Side by side where there's room for both, the preview under the box where there isn't
    <div className="@container mt-1.5">
      <div className="grid grid-cols-1 gap-4 @min-[44rem]:grid-cols-2">
        <div
          className={`flex flex-col overflow-hidden rounded-xl border focus-within:ring-2 focus-within:ring-ring/60 ${
            invalid ? "border-destructive" : "border-primary/50 focus-within:border-primary"
          }`}
        >
          <div role="group" aria-label="Formatting" className="flex flex-wrap items-center gap-0.5 border-b border-primary/20 bg-primary/5 p-1">
            {TOOLS.map((group, index) => (
              <Fragment key={index}>
                {index > 0 && <span aria-hidden="true" className="mx-1 h-5 w-px bg-primary/25" />}
                {group.map(({ label, icon: Icon, key, make }) => (
                  <button
                    key={label}
                    type="button"
                    title={key ? `${label} (Ctrl+${key.toUpperCase()} or ⌘${key.toUpperCase()})` : label}
                    aria-keyshortcuts={key ? `Control+${key.toUpperCase()} Meta+${key.toUpperCase()}` : undefined}
                    // Keeps the text box focused, with its selection showing
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => apply(make)}
                    className={toolClass}
                  >
                    <Icon className="size-4" aria-hidden="true" />
                    <span className="sr-only">{label}</span>
                  </button>
                ))}
              </Fragment>
            ))}
          </div>
          <textarea
            ref={area}
            id={id}
            rows={10}
            maxLength={maxLength}
            value={value}
            placeholder={placeholder}
            aria-invalid={invalid}
            aria-describedby={describedBy}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={onKeyDown}
            className="block min-h-60 w-full flex-1 resize-y bg-transparent px-4 py-3 text-base leading-relaxed text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
        </div>
        <section aria-labelledby={`${id}-preview`} className="rounded-xl border border-dashed border-primary/30 p-4">
          <p id={`${id}-preview`} className="text-xs font-bold tracking-wider text-muted-foreground uppercase">
            Preview
          </p>
          {value.trim() ? (
            <FormattedDescription text={value} className="mt-2" />
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">How customers see it shows here as you type.</p>
          )}
        </section>
      </div>
    </div>
  );
}
