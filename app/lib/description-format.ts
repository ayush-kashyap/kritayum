// Product descriptions are written with a few marks, as in Markdown, so they stay readable as plain
// text, and a description written without any shows as it was typed:
//
//   ## Fabric & feel        a subheading
//   - Soft cotton           a bulleted list (* or • work too)
//   1. Machine wash cold    a numbered list
//   **bold**  _italic_      inside any line (*italic* works too)
//   ---                     a dividing line (*** or ___ work too)
//
// A blank line starts a new paragraph; a single line break stays a line break. Nothing here is HTML:
// the page shows every character as text, so a description can't add links, scripts or styles.

export type Run = { text: string; bold: boolean; italic: boolean };

export type DescriptionBlock =
  | { kind: "heading"; runs: Run[] }
  | { kind: "paragraph"; lines: Run[][] }
  | { kind: "bullets"; items: Run[][] }
  | { kind: "numbers"; start: number; items: Run[][] }
  | { kind: "divider" };

// Each needs a space after its mark, so "#1 seller", "-5%" and "2024." stay ordinary text
const HEADING = /^#{1,6}\s+(.*)$/;
const BULLET = /^[-*•]\s+(.*)$/;
const NUMBERED = /^(\d{1,4})[.)]\s+(.*)$/;
// Three or more of the same mark, alone on a line, spaces allowed between: "---", "* * *"
const DIVIDER = /^([-*_])(?:\s*\1){2,}$/;

// Bold and italic in one (***), bold, then italic with *, then italic with _. Each takes the shortest
// stretch it can, so "**a** and **b**" is two bold words. Marks hug the words they format ("** a **" is
// left as typed), and _ only counts at a word's edge, so a name like size_chart_v2 isn't made italic.
const INLINE =
  /\*\*\*([^\s*](?:.*?[^\s*])??)\*\*\*|\*\*(\S(?:.*?\S)??)\*\*|\*([^\s*](?:.*?[^\s*])??)\*|(^|[^A-Za-z0-9])_([^\s_](?:.*?[^\s_])??)_(?![A-Za-z0-9])/;

function parseRuns(text: string, bold = false, italic = false): Run[] {
  const runs: Run[] = [];
  const add = (piece: string) => {
    if (!piece) return;
    const last = runs[runs.length - 1];
    if (last && last.bold === bold && last.italic === italic) last.text += piece;
    else runs.push({ text: piece, bold, italic });
  };
  let rest = text;
  while (rest) {
    const match = INLINE.exec(rest);
    if (!match) {
      add(rest);
      break;
    }
    const [whole, boldItalic, boldText, starItalic, beforeUnderscore = "", underscoreItalic] = match;
    // The character before an _ belongs to the text ahead of it
    add(rest.slice(0, match.index) + beforeUnderscore);
    const inner =
      boldItalic !== undefined
        ? parseRuns(boldItalic, true, true)
        : boldText !== undefined
          ? parseRuns(boldText, true, italic)
          : parseRuns(starItalic ?? underscoreItalic, bold, true);
    for (const run of inner) {
      const last = runs[runs.length - 1];
      if (last && last.bold === run.bold && last.italic === run.italic) last.text += run.text;
      else runs.push({ ...run });
    }
    rest = rest.slice(match.index + whole.length);
  }
  return runs;
}

export function parseDescription(text: string): DescriptionBlock[] {
  const blocks: DescriptionBlock[] = [];
  // The paragraph or list that the next line can join
  let open: DescriptionBlock | null = null;
  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim();
    if (!line) {
      open = null;
      continue;
    }
    // Before lists, so "* * *" is a divider rather than a bullet
    if (DIVIDER.test(line)) {
      open = null;
      blocks.push({ kind: "divider" });
      continue;
    }
    // Matched before trimming the end, so "- " (a list item still being typed) counts as one
    const start = raw.trimStart();
    const heading = HEADING.exec(start);
    if (heading) {
      open = null;
      const runs = parseRuns(heading[1].trim());
      if (runs.length > 0) blocks.push({ kind: "heading", runs });
      continue;
    }
    const bullet = BULLET.exec(start);
    if (bullet) {
      if (open?.kind !== "bullets") {
        open = { kind: "bullets", items: [] };
        blocks.push(open);
      }
      const runs = parseRuns(bullet[1].trim());
      if (runs.length > 0) open.items.push(runs);
      continue;
    }
    const numbered = NUMBERED.exec(start);
    if (numbered) {
      if (open?.kind !== "numbers") {
        open = { kind: "numbers", start: Number(numbered[1]), items: [] };
        blocks.push(open);
      }
      const runs = parseRuns(numbered[2].trim());
      if (runs.length > 0) open.items.push(runs);
      continue;
    }
    if (open?.kind !== "paragraph") {
      open = { kind: "paragraph", lines: [] };
      blocks.push(open);
    }
    open.lines.push(parseRuns(line));
  }
  // Lists whose items are all still empty
  return blocks.filter((block) => !("items" in block) || block.items.length > 0);
}

const plain = (runs: Run[]) => runs.map((run) => run.text).join("");

// The description without its marks, for search engines and link previews
export function descriptionText(text: string) {
  return parseDescription(text)
    .filter((block) => block.kind !== "divider")
    .map((block) => {
      switch (block.kind) {
        case "heading":
          return plain(block.runs);
        case "paragraph":
          return block.lines.map(plain).join("\n");
        case "bullets":
          return block.items.map((item) => `• ${plain(item)}`).join("\n");
        case "numbers":
          return block.items.map((item, index) => `${block.start + index}. ${plain(item)}`).join("\n");
      }
    })
    .join("\n\n");
}
