// The changes the description's formatting buttons and keys make to its text. Each takes the text and
// what's selected in it, and gives the new text and what to select afterwards. The marks they write are
// the ones app/lib/description-format.ts reads.

export type Edit = { value: string; start: number; end: number };
export type LineStyle = "heading" | "bullets" | "numbers";

// A subheading, bullet or number at a line's start, with the spaces around it
const LINE_MARK = /^\s*(?:#{1,6}|[-*•]|\d{1,4}[.)])\s+/;
const LIST_MARK = /^(\s*)([-*•]|\d{1,4}[.)])\s+/;
// What counts as part of a word when the cursor sits in one: hyphens and apostrophes do
const WORD_CHAR = /[^\s*_.,;:!?()[\]{}"<>]/;

function lineStyle(line: string): LineStyle | null {
  const text = line.trimStart();
  if (/^#{1,6}\s/.test(text)) return "heading";
  if (/^[-*•]\s/.test(text)) return "bullets";
  if (/^\d{1,4}[.)]\s/.test(text)) return "numbers";
  return null;
}

// The whole lines the selection touches. A selection ending just after a line break (as a triple
// click leaves it) doesn't reach into the next line.
function lineRange(value: string, start: number, end: number) {
  const from = start === 0 ? 0 : value.lastIndexOf("\n", start - 1) + 1;
  const last = end > start && value[end - 1] === "\n" ? end - 1 : end;
  const next = value.indexOf("\n", last);
  return { from, to: next === -1 ? value.length : next };
}

function replaceLines(edit: Edit, change: (lines: string[]) => string[]): Edit {
  const { from, to } = lineRange(edit.value, edit.start, edit.end);
  const before = edit.value.slice(from, to);
  const block = change(before.split("\n")).join("\n");
  const value = edit.value.slice(0, from) + block + edit.value.slice(to);
  if (edit.start === edit.end && !before.includes("\n")) {
    // A cursor stays where it was in the line's text, and never lands inside the new mark
    const markEnd = from + (LINE_MARK.exec(block)?.[0].length ?? 0);
    const caret = Math.min(Math.max(edit.start + block.length - before.length, markEnd), from + block.length);
    return { value, start: caret, end: caret };
  }
  return { value, start: from, end: from + block.length };
}

// Bold ("**") or italic ("_") on and off
export function toggleInline(edit: Edit, mark: "**" | "_"): Edit {
  const { value } = edit;
  const other = mark === "**" ? "_" : "**";
  // Formatting can't cross a line break, so each line gets its own marks
  if (value.slice(edit.start, edit.end).replace(/\n$/, "").includes("\n")) {
    return replaceLines(edit, (lines) => {
      const parts = lines.map((line) => {
        const lead = LINE_MARK.exec(line)?.[0] ?? /^\s*/.exec(line)?.[0] ?? "";
        const text = line.slice(lead.length).trimEnd();
        return { lead, text, wrapped: text.length > mark.length * 2 && text.startsWith(mark) && text.endsWith(mark) };
      });
      const filled = parts.filter((part) => part.text);
      const unwrap = filled.length > 0 && filled.every((part) => part.wrapped);
      return parts.map(({ lead, text, wrapped }) => {
        if (!text) return lead + text;
        if (unwrap) return lead + text.slice(mark.length, -mark.length);
        return wrapped ? lead + text : `${lead}${mark}${text}${mark}`;
      });
    });
  }

  let start = edit.start;
  let end = edit.end;
  // Spaces stay outside the marks, or they wouldn't count: "**soft** cotton", not "**soft **cotton"
  while (start < end && /\s/.test(value[start])) start++;
  while (end > start && /\s/.test(value[end - 1])) end--;
  // Just a cursor in a word: the whole word
  if (start === end) {
    while (start > 0 && WORD_CHAR.test(value[start - 1])) start--;
    while (end < value.length && WORD_CHAR.test(value[end])) end++;
  }

  // Already formatted: the marks just outside the selection, maybe outside the other kind's marks
  // too (**_word_**), or just inside it
  for (const gap of ["", other]) {
    const open = start - gap.length - mark.length;
    const close = end + gap.length;
    if (
      open >= 0 &&
      value.startsWith(mark, open) &&
      value.slice(start - gap.length, start) === gap &&
      value.startsWith(gap, end) &&
      value.startsWith(mark, close)
    ) {
      return {
        value: value.slice(0, open) + value.slice(open + mark.length, close) + value.slice(close + mark.length),
        start: start - mark.length,
        end: end - mark.length,
      };
    }
  }
  const selected = value.slice(start, end);
  if (selected.length > mark.length * 2 && selected.startsWith(mark) && selected.endsWith(mark)) {
    const inner = selected.slice(mark.length, -mark.length);
    return { value: value.slice(0, start) + inner + value.slice(end), start, end: start + inner.length };
  }

  // Nothing to wrap: the marks go in with the cursor between them, ready to type
  return {
    value: `${value.slice(0, start)}${mark}${selected}${mark}${value.slice(end)}`,
    start: start + mark.length,
    end: end + mark.length,
  };
}

// Subheading, bulleted or numbered list on and off for the lines the selection touches. Lines that
// are already another style change to this one.
export function toggleLineStyle(edit: Edit, style: LineStyle): Edit {
  return replaceLines(edit, (lines) => {
    const filled = lines.filter((line) => line.trim());
    const remove = filled.length > 0 && filled.every((line) => lineStyle(line) === style);
    let number = 0;
    return lines.map((line) => {
      // Blank lines between the chosen ones stay blank, so the paragraphs around them don't join
      if (!line.trim() && lines.length > 1) return line;
      const text = line.replace(LINE_MARK, "").replace(/^\s+/, "");
      if (remove) return text;
      number += 1;
      return `${style === "heading" ? "##" : style === "bullets" ? "-" : `${number}.`} ${text}`;
    });
  });
}

// Enter in a list item starts the next one; Enter in an empty item ends the list. Null when Enter
// should just break the line.
export function continueList({ value, start, end }: Edit): Edit | null {
  if (start !== end) return null;
  const { from, to } = lineRange(value, start, start);
  const line = value.slice(from, to);
  const match = LIST_MARK.exec(line);
  // Not a list, or the cursor is before the item's text
  if (!match || start < from + match[0].length) return null;
  if (!line.slice(match[0].length).trim()) {
    return { value: value.slice(0, from) + value.slice(to), start: from, end: from };
  }
  const [, indent, marker] = match;
  const next = /^\d/.test(marker) ? `${Number.parseInt(marker, 10) + 1}${marker.slice(-1)}` : marker;
  const insert = `\n${indent}${next} `;
  // Spaces either side of the cursor go, but never the space after this item's mark
  let cut = start;
  while (cut > from + match[0].length && /[ \t]/.test(value[cut - 1])) cut--;
  const rest = value.slice(start).replace(/^[ \t]+/, "");
  const caret = cut + insert.length;
  return { value: value.slice(0, cut) + insert + rest, start: caret, end: caret };
}
