"use client";

import { useRouter } from "next/navigation";
import {
  Bold,
  CircleHelp,
  Eye,
  Heading2,
  Italic,
  Link2,
  List,
  ListOrdered,
  Mail,
  Send,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Section } from "@/app/(shop)/account/account-ui";
import {
  fieldErrorClass,
  hintClass,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/app/components/forms/styles";
import Select from "@/app/components/forms/select";
import { GENERIC_ERROR, sendJson } from "@/app/lib/api-client";
import {
  EMAIL_LIMITS,
  emailContentProblems,
  firstName,
  FORMATTING_HELP,
  MAX_PEOPLE,
  readAddresses,
  type EmailContent,
  type EmailSender,
} from "@/app/lib/emails/composed-email";
import EmailPreview from "./email-preview";

type Audience = "people" | "customers";

// In the order they appear, so the first one with a problem gets focus
const FIELDS = ["audience", "people", "from", "subject", "heading", "message", "buttonLabel", "buttonUrl"] as const;
type Field = (typeof FIELDS)[number];

// from: the address it was sent from, chosen again when it can still be sent from
export type ComposerStart = { content?: Partial<EmailContent>; audience?: Audience; from?: string };

type ComposerProps = {
  admin: { email: string; name: string };
  // The addresses it can be sent from, MAIL_FROM first; empty while sending isn't set up
  senders: EmailSender[];
  // MAIL_REPLY_TO: where replies go, whichever address sends it; null when they go back to the sender
  replyTo: string | null;
  customers: number;
  unsubscribedCustomers: number;
  // "Use as a new email": the words of one sent before
  start?: ComposerStart;
};

const BLANK: EmailContent = { subject: "", heading: "", message: "", greeting: true, buttonLabel: "", buttonUrl: "" };

// Writes an email in the shop's template, shows it as it will look, and sends it through Brevo
export default function EmailComposer(props: ComposerProps) {
  // Next keeps a page that's been left alive but hidden, with whatever was typed in it. Once an email
  // is sent, the composer starts over as soon as it's out of sight, so "New email" opens empty next time.
  const [round, setRound] = useState(0);
  const sent = useRef(false);
  useEffect(
    () => () => {
      if (!sent.current) return;
      sent.current = false;
      setRound((current) => current + 1);
    },
    [],
  );
  return (
    <Composer
      key={round}
      {...props}
      onSent={() => {
        sent.current = true;
      }}
    />
  );
}

function Composer({ admin, senders, replyTo, customers, unsubscribedCustomers, start, onSent }: ComposerProps & { onSent: () => void }) {
  const router = useRouter();
  const [audience, setAudience] = useState<Audience>(start?.audience ?? "people");
  const [fromAddress, setFromAddress] = useState(start?.from ?? "");
  const sender = senders.find((one) => one.address === fromAddress) ?? senders[0] ?? null;
  const [people, setPeople] = useState("");
  const [content, setContent] = useState<EmailContent>({ ...BLANK, ...start?.content });
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<Field, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<"test" | "send" | null>(null);
  const [confirming, setConfirming] = useState(false);
  // Sent with the email, so sending it twice by accident (a second click, a retry) sends it once.
  // Any change makes it a new email.
  const sendKey = useRef<string | null>(null);
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const ready = sender !== null;
  // Said beside the buttons while any field still shows a problem
  const shownError = error ?? (Object.values(fieldErrors).some(Boolean) ? "Check the highlighted details." : null);

  const addresses = readAddresses(people);
  const reachable = customers - unsubscribedCustomers;
  const count = audience === "customers" ? reachable : addresses.valid.length;
  const written = content.subject.trim() !== "" || content.message.trim() !== "" || people.trim() !== "";

  // Leaving the page loses what's written: the browser asks first
  useEffect(() => {
    if (!written || busy === "send") return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [written, busy]);

  function changed(field: Field) {
    sendKey.current = null;
    setFieldErrors((errors) => (errors[field] ? { ...errors, [field]: undefined } : errors));
    setNotice(null);
  }
  function update(patch: Partial<EmailContent>, field: Field) {
    setContent((current) => ({ ...current, ...patch }));
    changed(field);
  }

  // Problems with fields are shown at each field; message is for anything else
  function showProblems(fields: Partial<Record<Field, string>>, message: string | null) {
    setFieldErrors(fields);
    setError(message);
    const first = FIELDS.find((field) => fields[field]);
    if (first) document.getElementById(first === "audience" ? `email-audience-${audience}` : `email-${first}`)?.focus();
  }

  // The same checks the server makes, so the "Send now?" window only opens for an email that can go
  function problems() {
    const found: Partial<Record<Field, string>> = { ...emailContentProblems(content) };
    if (audience === "customers") {
      if (customers === 0) found.audience = "There are no customers yet";
      else if (reachable === 0) found.audience = "Every customer has unsubscribed from these emails";
    } else if (addresses.invalid.length > 0) {
      const shown = addresses.invalid.slice(0, 3).map((word) => `“${word.slice(0, 60)}”`).join(", ");
      found.people = `${addresses.invalid.length === 1 ? "This isn't an email address" : "These aren't email addresses"}: ${shown}${addresses.invalid.length > 3 ? ` and ${addresses.invalid.length - 3} more` : ""}`;
    } else if (addresses.valid.length === 0) {
      found.people = "Add at least one email address";
    } else if (addresses.valid.length > MAX_PEOPLE) {
      found.people = `Send to at most ${MAX_PEOPLE} addresses at once, or choose All customers`;
    }
    return found;
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    const found = problems();
    if (Object.keys(found).length > 0) return showProblems(found, null);
    setFieldErrors({});
    setConfirming(true);
  }

  async function send() {
    setBusy("send");
    setError(null);
    // randomUUID needs https (or localhost); the time and a random number do as well here
    sendKey.current ??= crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const { status, data } = await sendJson<{ email: { id: string } }>("/api/admin/emails", "POST", {
      ...content,
      from: sender?.address,
      audience,
      people,
      clientKey: sendKey.current,
    });
    if ((status === 201 || status === 200) && data.email) {
      // Stays busy until the email's page opens, showing who got it
      onSent();
      router.push(`/v1/admin/emails/${data.email.id}?sent=1`);
      return;
    }
    setBusy(null);
    setConfirming(false);
    showProblems((data.fields ?? {}) as Partial<Record<Field, string>>, data.fields ? null : (data.error ?? GENERIC_ERROR));
  }

  async function sendTest() {
    setBusy("test");
    setError(null);
    setNotice(null);
    const found = emailContentProblems(content);
    if (Object.keys(found).length > 0) {
      setBusy(null);
      return showProblems(found, null);
    }
    const { status, data } = await sendJson<{ sentTo: string }>("/api/admin/emails/test", "POST", { ...content, from: sender?.address });
    setBusy(null);
    if (status === 200 && data.sentTo) {
      setNotice(`Test sent to ${data.sentTo}. It can take a minute to arrive.`);
      return;
    }
    showProblems((data.fields ?? {}) as Partial<Record<Field, string>>, data.fields ? null : (data.error ?? GENERIC_ERROR));
  }

  // ---------- Formatting buttons ----------

  // Puts text in place of from–to as if typed, so Undo takes it back, then selects selectFrom–selectTo
  function replace(from: number, to: number, text: string, selectFrom: number, selectTo: number) {
    const area = messageRef.current;
    if (!area) return;
    area.focus();
    area.setSelectionRange(from, to);
    if (!document.execCommand("insertText", false, text)) {
      update({ message: area.value.slice(0, from) + text + area.value.slice(to) }, "message");
      requestAnimationFrame(() => area.setSelectionRange(selectFrom, selectTo));
      return;
    }
    area.setSelectionRange(selectFrom, selectTo);
  }

  function format(kind: "bold" | "italic" | "link" | "list" | "numbered" | "heading" | "name") {
    const area = messageRef.current;
    if (!area) return;
    const { value, selectionStart: start, selectionEnd: end } = area;
    const selected = value.slice(start, end);
    if (kind === "bold" || kind === "italic") {
      const mark = kind === "bold" ? "**" : "*";
      const words = selected || (kind === "bold" ? "bold words" : "italic words");
      replace(start, end, `${mark}${words}${mark}`, start + mark.length, start + mark.length + words.length);
    } else if (kind === "link") {
      // With words chosen, the cursor goes where the address is typed; without, the placeholder words are selected
      const words = selected || "link words";
      const text = `[${words}](https://)`;
      if (selected) replace(start, end, text, start + text.length - 1, start + text.length - 1);
      else replace(start, end, text, start + 1, start + 1 + words.length);
    } else if (kind === "name") {
      replace(start, end, "{{name}}", start + 8, start + 8);
    } else {
      // Whole lines: each chosen line becomes a list item or heading, or stops being one
      const lineStart = value.lastIndexOf("\n", start - 1) + 1;
      const lastLineEnd = value.indexOf("\n", end > start && value[end - 1] === "\n" ? end - 1 : end);
      const lineEnd = lastLineEnd === -1 ? value.length : lastLineEnd;
      const lines = value.slice(lineStart, lineEnd).split("\n");
      const marker = { list: /^[-*•]\s+/, numbered: /^\d{1,3}[.)]\s+/, heading: /^#{1,3}\s+/ }[kind];
      const undo = lines.every((line) => marker.test(line));
      const text = lines
        .map((line, index) => {
          if (undo) return line.replace(marker, "");
          const bare = line.replace(/^(?:[-*•]|\d{1,3}[.)]|#{1,3})\s+/, "");
          return `${kind === "list" ? "- " : kind === "numbered" ? `${index + 1}. ` : "## "}${bare}`;
        })
        .join("\n");
      replace(lineStart, lineEnd, text, lineStart + text.length, lineStart + text.length);
    }
  }

  function onMessageKeys(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
    const kind = ({ b: "bold", i: "italic", k: "link" } as const)[event.key.toLowerCase() as "b" | "i" | "k"];
    if (!kind) return;
    event.preventDefault();
    format(kind);
  }

  const describe = (field: Field, hintId?: string) =>
    [fieldErrors[field] ? `email-${field}-error` : null, hintId].filter(Boolean).join(" ") || undefined;
  const errorFor = (field: Field) =>
    fieldErrors[field] && (
      <p id={`email-${field}-error`} className={fieldErrorClass}>
        {fieldErrors[field]}
      </p>
    );

  const who =
    audience === "customers"
      ? `all ${reachable} ${reachable === 1 ? "customer" : "customers"}`
      : count === 1
        ? addresses.valid[0]
        : `${count} people`;
  const sendLabel =
    audience === "customers"
      ? `Send to ${reachable} ${reachable === 1 ? "customer" : "customers"}`
      : count === 0
        ? "Send"
        : `Send to ${count} ${count === 1 ? "person" : "people"}`;

  const toolbar: [Parameters<typeof format>[0], string, LucideIcon, string?][] = [
    ["bold", "Bold", Bold, "Ctrl+B"],
    ["italic", "Italic", Italic, "Ctrl+I"],
    ["link", "Link", Link2, "Ctrl+K"],
    ["list", "List", List],
    ["numbered", "Numbered list", ListOrdered],
    ["heading", "Smaller heading", Heading2],
  ];

  return (
    <form onSubmit={onSubmit} noValidate className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_34rem] xl:items-start">
      <div className="space-y-6">
        <Section icon={Users} title="To" headingId="email-to">
          <fieldset aria-describedby={describe("audience")}>
            <legend className="sr-only">Who it goes to</legend>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(
                [
                  ["people", "Particular people", "Type their addresses, or find customers.", UserRound],
                  [
                    "customers",
                    "All customers",
                    `${customers} ${customers === 1 ? "customer" : "customers"}${
                      unsubscribedCustomers > 0 ? `. ${unsubscribedCustomers} unsubscribed and won't get it.` : "."
                    }`,
                    Users,
                  ],
                ] as const
              ).map(([value, label, hint, Icon]) => (
                <label
                  key={value}
                  className={`flex cursor-pointer gap-3 rounded-xl border p-4 has-focus-visible:outline-2 has-focus-visible:outline-ring ${
                    audience === value ? "border-primary bg-primary/5" : "border-primary/30 hover:bg-primary/5"
                  }`}
                >
                  <input
                    id={`email-audience-${value}`}
                    type="radio"
                    name="audience"
                    value={value}
                    checked={audience === value}
                    onChange={() => {
                      setAudience(value);
                      changed("audience");
                    }}
                    className="mt-1 size-4 shrink-0 accent-primary"
                  />
                  <span>
                    <span className="flex items-center gap-1.5 font-bold">
                      <Icon className="size-4 text-brand" aria-hidden="true" />
                      {label}
                    </span>
                    <span className="mt-0.5 block text-sm text-muted-foreground">{hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          {errorFor("audience")}

          {audience === "people" && (
            <div className="mt-5 space-y-5">
              <div>
                <label className={labelClass} htmlFor="email-people">
                  Email addresses
                </label>
                <textarea
                  id="email-people"
                  rows={3}
                  className={`${inputClass} h-auto py-3 leading-relaxed`}
                  placeholder="asha@example.com, ravi@example.com"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={people}
                  aria-invalid={Boolean(fieldErrors.people)}
                  aria-describedby={describe("people", "email-people-hint")}
                  onChange={(event) => {
                    setPeople(event.target.value);
                    changed("people");
                  }}
                />
                <p id="email-people-hint" className={hintClass}>
                  Separate them with commas or new lines. Each person gets their own copy, so nobody sees the
                  others.
                  {addresses.valid.length > 0 && (
                    <>
                      {" "}
                      <span className="font-bold text-foreground">
                        {addresses.valid.length} {addresses.valid.length === 1 ? "address" : "addresses"}.
                      </span>
                    </>
                  )}
                </p>
                {errorFor("people")}
              </div>
              <CustomerSearch
                chosen={addresses.valid}
                onAdd={(email) => {
                  setPeople((current) => {
                    const kept = current.replace(/[\s,;]+$/, "");
                    return kept ? `${kept}, ${email}` : email;
                  });
                  changed("people");
                }}
              />
            </div>
          )}
        </Section>

        <Section icon={Mail} title="Email" headingId="email-words" description="Written here, sent in the shop's email design.">
          <div className="space-y-5">
            {senders.length > 1 && sender ? (
              <div>
                <label className={labelClass} htmlFor="email-from">
                  From
                </label>
                <Select
                  id="email-from"
                  value={sender.address}
                  aria-invalid={Boolean(fieldErrors.from)}
                  aria-describedby={describe("from", "email-from-hint")}
                  onChange={(event) => {
                    setFromAddress(event.target.value);
                    changed("from");
                  }}
                >
                  {/* The address first, as that's what tells them apart when a phone cuts the end off */}
                  {senders.map((one) => (
                    <option key={one.address} value={one.address}>
                      {one.name ? `${one.address} (${one.name})` : one.address}
                    </option>
                  ))}
                </Select>
                <p id="email-from-hint" className={hintClass}>
                  {replyTo ? `Replies go to ${replyTo}.` : "Replies come back to this address."}
                </p>
                {errorFor("from")}
              </div>
            ) : (
              sender && (
                <div>
                  <p className={labelClass}>From</p>
                  <p className="mt-1.5 break-words">{sender.from}</p>
                  <p className={hintClass}>
                    To send from another address too, add it to MAIL_SENDERS in the site&apos;s settings, then restart
                    the site.
                  </p>
                  {errorFor("from")}
                </div>
              )
            )}

            <div>
              <label className={labelClass} htmlFor="email-subject">
                Subject
              </label>
              <input
                id="email-subject"
                className={inputClass}
                maxLength={EMAIL_LIMITS.subject}
                value={content.subject}
                aria-invalid={Boolean(fieldErrors.subject)}
                aria-describedby={describe("subject", "email-subject-hint")}
                onChange={(event) => update({ subject: event.target.value }, "subject")}
              />
              <p id="email-subject-hint" className={hintClass}>
                Write {"{{name}}"} to put in each person&apos;s first name.
              </p>
              {errorFor("subject")}
            </div>

            <div>
              <label className={labelClass} htmlFor="email-heading">
                Heading <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <input
                id="email-heading"
                className={inputClass}
                maxLength={EMAIL_LIMITS.heading}
                value={content.heading}
                placeholder={content.subject.trim() || undefined}
                aria-invalid={Boolean(fieldErrors.heading)}
                aria-describedby={describe("heading", "email-heading-hint")}
                onChange={(event) => update({ heading: event.target.value }, "heading")}
              />
              <p id="email-heading-hint" className={hintClass}>
                The big title at the top. Leave it empty to use the subject.
              </p>
              {errorFor("heading")}
            </div>

            <label className="flex cursor-pointer items-start gap-3">
              <input
                id="email-greeting"
                type="checkbox"
                checked={content.greeting}
                onChange={(event) => update({ greeting: event.target.checked }, "message")}
                className="mt-1 size-4 shrink-0 accent-primary"
              />
              <span>
                <span className="font-bold">Start with &ldquo;Hello {firstName(admin.name)},&rdquo;</span>
                <span className="block text-sm text-muted-foreground">With each person&apos;s own first name.</span>
              </span>
            </label>

            <div>
              <label className={labelClass} htmlFor="email-message">
                Message
              </label>
              <div
                role="toolbar"
                aria-label="Formatting"
                aria-controls="email-message"
                className="mt-1.5 flex flex-wrap gap-1 rounded-t-xl border border-b-0 border-primary/50 bg-primary/5 p-1.5"
              >
                {toolbar.map(([kind, label, Icon, keys]) => (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => format(kind)}
                    aria-label={label}
                    title={keys ? `${label} (${keys})` : label}
                    className="flex size-9 cursor-pointer items-center justify-center rounded-lg text-brand hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <Icon className="size-4" aria-hidden="true" />
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => format("name")}
                  title="Their first name"
                  className="flex h-9 cursor-pointer items-center rounded-lg px-2.5 text-sm font-bold text-brand hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-ring"
                >
                  {"{{name}}"}
                </button>
              </div>
              <textarea
                id="email-message"
                ref={messageRef}
                rows={14}
                maxLength={EMAIL_LIMITS.message}
                className={`${inputClass} mt-0! h-auto resize-y rounded-t-none! py-3 leading-relaxed`}
                placeholder={"Write the email here.\n\nLeave a blank line between paragraphs."}
                value={content.message}
                aria-invalid={Boolean(fieldErrors.message)}
                aria-describedby={describe("message", "email-message-hint")}
                onChange={(event) => update({ message: event.target.value }, "message")}
                onKeyDown={onMessageKeys}
              />
              <p id="email-message-hint" className={hintClass}>
                {content.message.length.toLocaleString("en-IN")} of {EMAIL_LIMITS.message.toLocaleString("en-IN")} characters.
              </p>
              {errorFor("message")}
              <details className="mt-3 rounded-xl border bg-background px-4 py-3 text-sm">
                <summary className="flex cursor-pointer items-center gap-2 font-bold text-brand">
                  <CircleHelp className="size-4" aria-hidden="true" />
                  Formatting help
                </summary>
                <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5">
                  {FORMATTING_HELP.map(([typed, result]) => (
                    <div key={typed} className="contents">
                      <dt>
                        <code className="rounded bg-primary/10 px-1.5 py-0.5 font-mono text-xs">{typed}</code>
                      </dt>
                      <dd className="text-muted-foreground">{result}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-3 text-muted-foreground">
                  A blank line starts a new paragraph. Web addresses become links by themselves.
                </p>
              </details>
            </div>

            <fieldset>
              <legend className={labelClass}>
                Button <span className="font-normal text-muted-foreground">(optional)</span>
              </legend>
              <div className="mt-1.5 grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div>
                  <label className="block text-sm text-muted-foreground" htmlFor="email-buttonLabel">
                    Words on the button
                  </label>
                  <input
                    id="email-buttonLabel"
                    className={inputClass}
                    maxLength={EMAIL_LIMITS.buttonLabel}
                    placeholder="Shop the sale"
                    value={content.buttonLabel}
                    aria-invalid={Boolean(fieldErrors.buttonLabel)}
                    aria-describedby={describe("buttonLabel")}
                    onChange={(event) => update({ buttonLabel: event.target.value }, "buttonLabel")}
                  />
                  {errorFor("buttonLabel")}
                </div>
                <div>
                  <label className="block text-sm text-muted-foreground" htmlFor="email-buttonUrl">
                    The page it opens
                  </label>
                  <input
                    id="email-buttonUrl"
                    type="url"
                    inputMode="url"
                    autoCapitalize="none"
                    spellCheck={false}
                    className={inputClass}
                    maxLength={EMAIL_LIMITS.buttonUrl}
                    placeholder="https://kritayum.in/sale"
                    value={content.buttonUrl}
                    aria-invalid={Boolean(fieldErrors.buttonUrl)}
                    aria-describedby={describe("buttonUrl")}
                    onChange={(event) => update({ buttonUrl: event.target.value }, "buttonUrl")}
                  />
                  {errorFor("buttonUrl")}
                </div>
              </div>
            </fieldset>
          </div>
        </Section>
      </div>

      <div className="space-y-6 xl:sticky xl:top-below-header">
        <Section icon={Eye} title="Preview" headingId="email-preview">
          <EmailPreview
            content={content}
            person={{ name: admin.name, customer: true, unsubscribeUrl: null }}
            from={sender?.from ?? null}
            caption="Shown with your name. Each person sees their own."
          />
        </Section>

        <section aria-labelledby="email-send-heading" className="rounded-2xl border bg-card p-5 sm:p-7">
          <h2 id="email-send-heading" className="sr-only">
            Send
          </h2>
          {!ready && (
            <p className="mb-4 rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive">
              Email sending isn&apos;t set up yet. Add the Brevo SMTP settings (SMTP_HOST, SMTP_USER, SMTP_PASS) and MAIL_FROM to the site&apos;s settings, then
              restart the site.
            </p>
          )}
          {shownError && (
            <p role="alert" className="mb-4 text-destructive">
              {shownError}
            </p>
          )}
          {notice && (
            <p role="status" className="mb-4 rounded-xl bg-primary/10 px-4 py-3 text-sm">
              {notice}
            </p>
          )}
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <button type="button" className={secondaryButtonClass} disabled={!ready || busy !== null} onClick={() => void sendTest()}>
              <Mail className="size-5" aria-hidden="true" />
              {busy === "test" ? "Sending a test…" : "Send a test to me"}
            </button>
            <button type="submit" className={`${primaryButtonClass} sm:flex-1`} disabled={!ready || busy !== null}>
              <Send className="size-5" aria-hidden="true" />
              {sendLabel}
            </button>
          </div>
          <p className={hintClass}>The test goes to {admin.email}, marked [Test].</p>
        </section>
      </div>

      {confirming && (
        <ConfirmSend
          subject={content.subject.trim()}
          who={who}
          // Said only when there's a choice, so the wrong one is caught before it goes
          from={senders.length > 1 ? (sender?.from ?? null) : null}
          skipped={audience === "customers" ? unsubscribedCustomers : 0}
          busy={busy === "send"}
          onSend={() => void send()}
          onCancel={() => setConfirming(false)}
        />
      )}
    </form>
  );
}

type Customer = { email: string; name: string; unsubscribed: boolean };

// Finds customers by name or email, to add them to "To"
function CustomerSearch({ chosen, onAdd }: { chosen: string[]; onAdd: (email: string) => void }) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ query: string; customers: Customer[] | null } | null>(null);
  const words = query.trim();

  useEffect(() => {
    if (words.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/admin/customers?q=${encodeURIComponent(words)}`, { signal: controller.signal });
        const data: { customers?: Customer[] } = await response.json();
        setFound({ query: words, customers: response.ok && data.customers ? data.customers : null });
      } catch {
        if (!controller.signal.aborted) setFound({ query: words, customers: null });
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [words]);

  // Only answers for what's in the box now
  const shown = words.length >= 2 && found?.query === words ? found : null;

  return (
    <div>
      <label className={labelClass} htmlFor="email-customer-search">
        Find a customer
      </label>
      <input
        id="email-customer-search"
        type="search"
        className={inputClass}
        placeholder="Name or email"
        autoComplete="off"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        // Enter here searches, rather than sending the email
        onKeyDown={(event) => {
          if (event.key === "Enter") event.preventDefault();
        }}
      />
      <p className="sr-only" aria-live="polite">
        {shown && (shown.customers === null ? "Couldn't search" : `${shown.customers.length} found`)}
      </p>
      {shown?.customers === null && <p className={fieldErrorClass}>Couldn&apos;t search just now. Try again.</p>}
      {shown?.customers?.length === 0 && <p className={hintClass}>No customers match &ldquo;{words}&rdquo;.</p>}
      {shown?.customers && shown.customers.length > 0 && (
        <ul aria-label="Customers found" className="mt-2 divide-y rounded-xl border bg-background">
          {shown.customers.map((customer) => {
            const added = chosen.includes(customer.email);
            return (
              <li key={customer.email} className="flex items-center gap-3 px-4 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold">{customer.name}</p>
                  <p className="truncate text-sm text-muted-foreground">{customer.email}</p>
                </div>
                {customer.unsubscribed ? (
                  <span className="text-sm text-muted-foreground">Unsubscribed</span>
                ) : (
                  <button
                    type="button"
                    disabled={added}
                    onClick={() => onAdd(customer.email)}
                    aria-label={added ? `${customer.name} is added` : `Add ${customer.name}`}
                    className="cursor-pointer rounded-lg border border-primary/50 px-3 py-1.5 text-sm font-bold text-brand hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-default disabled:border-transparent disabled:text-muted-foreground"
                  >
                    {added ? "Added" : "Add"}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// Asks before sending, in a window over the page. Cancel has focus, so a stray Enter sends nothing.
function ConfirmSend({ subject, who, from, skipped, busy, onSend, onCancel }: {
  subject: string;
  who: string;
  from: string | null;
  skipped: number;
  busy: boolean;
  onSend: () => void;
  onCancel: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const textId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    cancelRef.current?.focus();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={textId}
      onClose={onCancel}
      // Escape does nothing while it's sending
      onCancel={(event) => {
        if (busy) event.preventDefault();
      }}
      className="m-auto w-[calc(100%-1.5rem)] max-w-md rounded-2xl border bg-background p-0 text-left text-foreground shadow-xl backdrop:bg-black/50"
    >
      <div className="p-6">
        <h2 id={titleId} className="text-xl font-bold text-brand">
          Send this email now?
        </h2>
        <div id={textId} className="mt-2 space-y-2 text-base text-muted-foreground">
          <p>
            &ldquo;{subject}&rdquo; goes to <span className="font-bold text-foreground">{who}</span>, each with their own copy.
            {skipped > 0 && ` ${skipped} who unsubscribed won't get it.`}
          </p>
          {from && (
            <p>
              From <span className="font-bold break-words text-foreground">{from}</span>.
            </p>
          )}
          <p>Sent emails can&apos;t be taken back.</p>
          {busy && (
            <p role="status" className="text-foreground">
              Sending… This can take a minute when it&apos;s going to many people.
            </p>
          )}
        </div>
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button ref={cancelRef} type="button" className={secondaryButtonClass} disabled={busy} onClick={() => dialogRef.current?.close()}>
            Cancel
          </button>
          <button type="button" className={primaryButtonClass} disabled={busy} onClick={onSend}>
            <Send className="size-5" aria-hidden="true" />
            {busy ? "Sending…" : "Send now"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
