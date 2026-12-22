"use client";

import { Monitor, Smartphone } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { renderComposedEmail, type EmailContent, type EmailFor } from "@/app/lib/emails/composed-email";

// The email exactly as it's sent (the same code makes both), in a frame of its own so the site's
// styles and dark mode don't touch it. Nothing in it can run, and its links open in a new tab.
export default function EmailPreview({ content, person, from, caption }: {
  content: EmailContent;
  person: EmailFor;
  from: string | null;
  caption: string;
}) {
  const email = renderComposedEmail(content, person);
  const html = email.html.replace("<head>", '<head>\n  <base target="_blank">');
  // Redrawn a moment after typing stops, rather than on every key
  const [shown, setShown] = useState(html);
  useEffect(() => {
    const timer = setTimeout(() => setShown(html), 250);
    return () => clearTimeout(timer);
  }, [html]);

  const [phone, setPhone] = useState(false);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(640);
  // As tall as the email, so the page scrolls rather than the frame. The email's body is measured:
  // the frame's own page is never shorter than the frame, so it couldn't shrink back.
  const fit = useCallback(() => {
    const body = frameRef.current?.contentDocument?.body;
    if (body) setHeight(Math.max(320, Math.ceil(body.getBoundingClientRect().height)));
  }, []);
  useEffect(() => {
    const frame = requestAnimationFrame(fit);
    return () => cancelAnimationFrame(frame);
  }, [phone, fit]);

  return (
    <div>
      <dl className="space-y-1 rounded-xl border bg-background px-4 py-3 text-sm">
        <div className="flex gap-2">
          <dt className="w-16 shrink-0 text-muted-foreground">From</dt>
          <dd className="min-w-0 truncate">{from ?? "Not set up yet"}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="w-16 shrink-0 text-muted-foreground">Subject</dt>
          <dd className="min-w-0 truncate font-bold">{email.subject || <span className="font-normal text-muted-foreground">No subject yet</span>}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="w-16 shrink-0 text-muted-foreground">Preview</dt>
          <dd className="min-w-0 truncate text-muted-foreground">{email.preview || "—"}</dd>
        </div>
      </dl>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{caption}</p>
        <div className="flex rounded-lg border p-0.5" role="group" aria-label="Preview width">
          {(
            [
              [false, "Computer", Monitor],
              [true, "Phone", Smartphone],
            ] as const
          ).map(([value, label, Icon]) => (
            <button
              key={label}
              type="button"
              aria-pressed={phone === value}
              onClick={() => setPhone(value)}
              className={`flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-bold focus-visible:outline-2 focus-visible:outline-ring ${
                phone === value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-brand"
              }`}
            >
              <Icon className="size-4" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 overflow-hidden rounded-xl border bg-[#f8f2e8]">
        <iframe
          ref={frameRef}
          title="Email preview"
          srcDoc={shown}
          onLoad={fit}
          sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
          style={{ height }}
          className={`mx-auto block border-0 ${phone ? "w-[375px] max-w-full" : "w-full"}`}
        />
      </div>
    </div>
  );
}
