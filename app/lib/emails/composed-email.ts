// Emails written in the admin panel (Emails › New email), dressed in the same design as the
// sign-in code email (login-code-email.ts): the cream page, the card with the logo, the Georgia
// heading and the footer. What the admin writes is plain text with a little formatting (see
// FORMATTING_HELP), turned into the email's HTML and into its plain-text copy.
//
// Plain functions with nothing server-only, so the composer's preview is made by the very code
// that makes the email that's sent.

export const EMAIL_LIMITS = { subject: 150, heading: 150, message: 20_000, buttonLabel: 40, buttonUrl: 500 } as const;

// How many addresses one email can go to when they're typed in
export const MAX_PEOPLE = 500;

export type EmailContent = {
  subject: string;
  // The big title at the top. Empty: the subject is used.
  heading: string;
  message: string;
  // Starts the email with "Hello Asha,"
  greeting: boolean;
  // Both empty: no button
  buttonLabel: string;
  buttonUrl: string;
};

// An address the admin panel can send from. from is how it's sent, like "Kritayum <hello@kritayum.in>",
// and name the part people see in their inbox ("" when there's none).
export type EmailSender = { address: string; name: string; from: string };

export type EmailFor = {
  // The person's full name when known; the email uses the first word. Unknown: "there".
  name: string | null;
  // Their own unsubscribe page. null leaves the link out (the composer's preview).
  unsubscribeUrl: string | null;
  // Whether they have an account, for the footer's "why you're getting this"
  customer: boolean;
};

export const FORMATTING_HELP = [
  ["**bold**", "bold"],
  ["*italic*", "italic"],
  ["[words](https://…)", "a link"],
  ["- at the start of lines", "a list"],
  ["1. at the start of lines", "a numbered list"],
  ["## at the start of a line", "a smaller heading"],
  ["---", "a line across"],
  ["{{name}}", "their first name"],
] as const;

// The template's colours (login-code-email.ts)
const PAGE = "#f8f2e8";
const CARD = "#f0e6d9";
const LINE = "#d9c3aa";
const INK = "#282321";
const MUTED = "#8a7869";
const BROWN = "#5b4035";
const SERIF = "Georgia,'Iowan Old Style',serif";
const LOGO = "https://res.cloudinary.com/dsubn3ekx/image/upload/w_400/v1797310667/logo_tzwha7.png";

const HTML_ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (character) => HTML_ESCAPES[character]);

const EMAIL_PATTERN = /^[^\s@<>(),;:"[\]]+@[^\s@<>(),;:"[\]]+\.[^\s@<>(),;:"[\]]+$/;

// "Asha Rao" → "Asha"; unknown → "there", as the sign-in email greets new customers
export const firstName = (name: string | null) => name?.trim().split(/\s+/)[0] || "there";

// {{name}}, {{ Name }} and so on
const NAME_TAG = /\{\{\s*name\s*\}\}/gi;

// Only web and email links become links; anything else stays as the words typed
function safeUrl(url: string) {
  return /^(https?:\/\/[^\s<>"]+|mailto:[^\s<>"]+@[^\s<>"]+)$/i.test(url) ? url : null;
}

// Characters from the Private Use Area mark the spots where links and names go back in, after the
// text around them is escaped and formatted. Any such characters typed in are dropped first.
const SLOT_START = "";
const SLOT_END = "";
const SLOTS = /(\d+)/g;

type Formatted = { html: string; text: string };

// Bold and italic, on text that's already escaped (html) or plain (text)
function emphasis(source: string, html: boolean) {
  const wrap = (tag: string) => (_: string, inner: string) => (html ? `<${tag}>${inner}</${tag}>` : inner);
  return source
    .replace(/\*\*(?=\S)(.+?)(?<=\S)\*\*/g, wrap("strong"))
    .replace(/(?<![\w*])\*(?=[^\s*])(.+?)(?<=[^\s*])\*(?![\w*])/g, wrap("em"))
    .replace(/(?<![\w_])_(?=[^\s_])(.+?)(?<=[^\s_])_(?![\w_])/g, wrap("em"));
}

// One line or paragraph's words: links, bare web addresses, {{name}}, bold and italic
function inline(source: string, name: string): Formatted {
  const slots: Formatted[] = [];
  const slot = (value: Formatted) => `${SLOT_START}${slots.push(value) - 1}${SLOT_END}`;
  let rest = source.replace(/[]/g, "");

  // [words](https://…)
  rest = rest.replace(/\[([^\]\n]+)\]\(\s*<?([^\s()<>]+)>?\s*\)/g, (whole, label: string, url: string) => {
    const href = safeUrl(url);
    if (!href) return whole;
    const words = inline(label, name);
    return slot({
      html: `<a href="${escapeHtml(href)}" style="color:${BROWN};text-decoration:underline;">${words.html}</a>`,
      text: words.text === url ? url : `${words.text} (${url})`,
    });
  });
  // Web addresses typed as they are. A full stop or bracket at the end is the sentence's, not the address's.
  rest = rest.replace(/\bhttps?:\/\/[^\s<>"]*[^\s<>"().,;:!?'*_]/gi, (url) =>
    slot({ html: `<a href="${escapeHtml(url)}" style="color:${BROWN};text-decoration:underline;">${escapeHtml(url)}</a>`, text: url }),
  );
  rest = rest.replace(NAME_TAG, () => slot({ html: escapeHtml(name), text: name }));

  const fill = (formatted: string, key: keyof Formatted) => formatted.replace(SLOTS, (_, index: string) => slots[Number(index)][key]);
  return { html: fill(emphasis(escapeHtml(rest), true), "html"), text: fill(emphasis(rest, false), "text") };
}

type Block =
  | { kind: "paragraph"; lines: string[] }
  | { kind: "list"; ordered: boolean; start: number; items: string[] }
  | { kind: "heading"; text: string }
  | { kind: "rule" };

// The message's paragraphs, lists, headings and lines, read line by line. A blank line ends a
// paragraph; a list can follow a line of text straight away ("Here's what's new:" then "- …").
function blocks(message: string): Block[] {
  const found: Block[] = [];
  let open: Block | null = null;
  for (const raw of message.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim();
    const bullet = line.match(/^[-*•]\s+(.*)$/);
    const numbered = line.match(/^(\d{1,3})[.)]\s+(.*)$/);
    const heading = line.match(/^#{1,3}\s+(.*)$/);
    if (line === "") {
      open = null;
    } else if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(line)) {
      found.push({ kind: "rule" });
      open = null;
    } else if (heading) {
      found.push({ kind: "heading", text: heading[1] });
      open = null;
    } else if (bullet || numbered) {
      const ordered = Boolean(numbered);
      const item = bullet ? bullet[1] : numbered![2];
      if (open?.kind === "list" && open.ordered === ordered) open.items.push(item);
      else found.push((open = { kind: "list", ordered, start: numbered ? Number(numbered[1]) : 1, items: [item] }));
    } else if (open?.kind === "paragraph") {
      open.lines.push(line);
    } else {
      found.push((open = { kind: "paragraph", lines: [line] }));
    }
  }
  return found;
}

const TEXT_STYLE = `font-family:${SERIF};font-size:15px;line-height:26px;color:${INK};`;

// The message as the email's HTML and as plain text
export function formatMessage(message: string, name: string): Formatted {
  const html: string[] = [];
  const text: string[] = [];
  for (const block of blocks(message)) {
    if (block.kind === "rule") {
      html.push(`<hr style="border:0;border-top:1px solid ${LINE};margin:24px 0;">`);
      text.push("———");
    } else if (block.kind === "heading") {
      const words = inline(block.text, name);
      html.push(`<h2 style="margin:24px 0 10px;font-family:${SERIF};font-size:20px;font-weight:400;line-height:1.35;color:${INK};">${words.html}</h2>`);
      text.push(words.text.toUpperCase());
    } else if (block.kind === "list") {
      const items = block.items.map((item) => inline(item, name));
      const tag = block.ordered ? "ol" : "ul";
      const start = block.ordered && block.start !== 1 ? ` start="${block.start}"` : "";
      html.push(
        `<${tag}${start} style="margin:0 0 16px;padding:0 0 0 24px;${TEXT_STYLE}">${items
          .map((item) => `<li style="margin:0 0 6px;">${item.html}</li>`)
          .join("")}</${tag}>`,
      );
      text.push(items.map((item, index) => `${block.ordered ? `${block.start + index}.` : "-"} ${item.text}`).join("\n"));
    } else {
      const lines = block.lines.map((line) => inline(line, name));
      html.push(`<p style="margin:0 0 16px;${TEXT_STYLE}">${lines.map((line) => line.html).join("<br>")}</p>`);
      text.push(lines.map((line) => line.text).join("\n"));
    }
  }
  return { html: html.join("\n"), text: text.join("\n\n") };
}

// The subject with {{name}} filled in
export const personalSubject = (subject: string, name: string | null) => subject.trim().replace(NAME_TAG, firstName(name));

// What the admin wrote, as the email one person gets: its subject, HTML and plain-text copy
export function renderComposedEmail(content: EmailContent, person: EmailFor) {
  const name = firstName(person.name);
  const subject = personalSubject(content.subject, person.name);
  const heading = (content.heading.trim() || content.subject.trim()).replace(NAME_TAG, name);
  const message = formatMessage(content.message, name);
  const button =
    content.buttonLabel.trim() && safeUrl(content.buttonUrl.trim())
      ? { label: content.buttonLabel.trim(), url: content.buttonUrl.trim() }
      : null;
  const year = String(new Date().getFullYear());
  // The words inbox lists show after the subject, instead of the logo's name
  const preview = message.text.replace(/\s+/g, " ").trim().slice(0, 140);
  const why = person.customer ? "You're getting this email because you have a Kritayum account." : "You're getting this email from Kritayum.";

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="light only">
  <meta name="supported-color-schemes" content="light only">
  <title>${escapeHtml(subject)}</title>
  <style>
    :root { color-scheme: light only; supported-color-schemes: light only; }
  </style>
</head>
<body style="margin:0;padding:0;background-color:${PAGE};font-family:${SERIF};color:${INK};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeHtml(preview)}${"&#847;&zwnj;&nbsp;".repeat(40)}</div>
<table width="100%" cellpadding="0" cellspacing="0" border="0" role="presentation" style="background-color:${PAGE};padding:40px 16px;">
  <tr>
    <td align="center">
      <table width="100%" cellpadding="0" cellspacing="0" border="0" role="presentation"
        style="max-width:500px;background-color:${CARD};border:1px solid ${LINE};border-radius:12px;">
        <tr>
          <td align="center" style="padding:36px 24px 24px;">
            <img src="${LOGO}" alt="Kritayum" width="200"
              style="display:block;width:200px;height:auto;border:0;outline:none;text-decoration:none;">
          </td>
        </tr>
        <tr>
          <td align="center" style="padding:20px 32px 8px;">
            <h1 style="font-family:${SERIF};font-size:30px;font-weight:400;line-height:1.3;color:${INK};margin:0;">${escapeHtml(heading)}</h1>
          </td>
        </tr>
        <tr>
          <td style="padding:24px 32px 8px;">
${content.greeting ? `            <p style="margin:0 0 16px;${TEXT_STYLE}">Hello ${escapeHtml(name)},</p>\n` : ""}${message.html}
          </td>
        </tr>
${
  button
    ? `        <tr>
          <td align="center" style="padding:8px 32px 32px;">
            <table cellpadding="0" cellspacing="0" border="0" role="presentation">
              <tr>
                <td style="border-radius:8px;background-color:${BROWN};">
                  <a href="${escapeHtml(button.url)}" style="display:inline-block;padding:14px 28px;font-family:Arial,sans-serif;font-size:14px;font-weight:bold;letter-spacing:0.5px;color:${PAGE};text-decoration:none;border-radius:8px;">${escapeHtml(button.label)}</a>
                </td>
              </tr>
            </table>
          </td>
        </tr>
`
    : ""
}        <tr>
          <td align="center" style="padding:24px 20px;border-top:1px solid ${LINE};">
            <p style="font-family:Arial,sans-serif;font-size:11px;line-height:20px;color:${MUTED};margin:0;">
              ${why}${
                person.unsubscribeUrl
                  ? `<br><a href="${escapeHtml(person.unsubscribeUrl)}" style="color:${MUTED};text-decoration:underline;">Unsubscribe</a> from emails like this.`
                  : ""
              }
              <br><br>
              &copy; ${year} Kritayum. All rights reserved.
            </p>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>
`;

  const text = [
    heading,
    content.greeting ? `Hello ${name},` : null,
    message.text,
    button ? `${button.label}: ${button.url}` : null,
    "—",
    why,
    person.unsubscribeUrl ? `Unsubscribe: ${person.unsubscribeUrl}` : null,
    `© ${year} Kritayum`,
  ]
    .filter((part) => part !== null && part !== "")
    .join("\n\n");

  return { subject, html, text: `${text}\n`, preview };
}

// What's wrong with an email before it can be sent, by field
export function emailContentProblems(content: EmailContent) {
  const problems: Partial<Record<keyof EmailContent, string>> = {};
  const subject = content.subject.trim();
  if (!subject) problems.subject = "Write a subject";
  else if (subject.length > EMAIL_LIMITS.subject) problems.subject = `Keep the subject to ${EMAIL_LIMITS.subject} characters`;
  else if (/[\r\n]/.test(subject)) problems.subject = "Keep the subject on one line";
  if (content.heading.trim().length > EMAIL_LIMITS.heading) problems.heading = `Keep the heading to ${EMAIL_LIMITS.heading} characters`;
  if (!content.message.trim()) problems.message = "Write the message";
  else if (content.message.length > EMAIL_LIMITS.message) {
    problems.message = `Keep the message to ${EMAIL_LIMITS.message.toLocaleString("en-IN")} characters`;
  }
  const label = content.buttonLabel.trim();
  const url = content.buttonUrl.trim();
  if (label && !url) problems.buttonUrl = "Add the link the button opens, or clear the button's words";
  if (url && !label) problems.buttonLabel = "Add the words on the button, or clear its link";
  if (label.length > EMAIL_LIMITS.buttonLabel) problems.buttonLabel = `Keep the button's words to ${EMAIL_LIMITS.buttonLabel} characters`;
  if (url && (url.length > EMAIL_LIMITS.buttonUrl || !/^https?:\/\/[^\s<>"]+\.[^\s<>"]+$/i.test(url))) {
    problems.buttonUrl = "Use a full web address, like https://kritayum.in/sale";
  }
  return problems;
}

// The addresses typed or pasted into "To": separated by commas, semicolons, spaces or new lines,
// and "Asha Rao <asha@example.com>" as mail apps copy them. Lowercased, each once.
export function readAddresses(typed: string) {
  const valid: string[] = [];
  const invalid: string[] = [];
  for (const part of typed.split(/[,;\n]+/)) {
    const bracketed = part.match(/<([^<>]+)>/);
    for (const word of bracketed ? [bracketed[1]] : part.split(/\s+/)) {
      const address = word.trim().toLowerCase();
      if (!address) continue;
      if (!EMAIL_PATTERN.test(address)) {
        if (!invalid.includes(word.trim())) invalid.push(word.trim());
      } else if (!valid.includes(address)) {
        valid.push(address);
      }
    }
  }
  return { valid, invalid };
}
