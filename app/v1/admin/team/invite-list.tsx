"use client";

import { Check, Copy } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { dangerButtonClass } from "@/app/components/forms/styles";
import { countdownText, GENERIC_ERROR, sendJson } from "@/app/lib/api-client";
import type { TeamInvite } from "@/app/lib/team-invites";

// The codes that accept invitations, as only the person who sent each one sees them. The server keeps
// codes hashed and never shows one again, so this tab keeps the codes it was given (in session storage,
// gone when the tab closes) to show them in the list until they stop working. Leaving the page and
// coming back in another tab means making a new code.

const CODE_EVENT = "team-invite-code";
const storageKey = (id: string) => `team-invite-code:${id}`;

type StoredCode = { code: string; expiresAt: string };

// Keeps a code this tab was given for an invitation, so its row shows it
export function rememberCode(id: string, code: string, expiresAt: string) {
  try {
    sessionStorage.setItem(storageKey(id), JSON.stringify({ code, expiresAt } satisfies StoredCode));
  } catch {
    // Storage is off: the code shows only until the page reloads
    memoryCodes.set(id, JSON.stringify({ code, expiresAt }));
  }
  window.dispatchEvent(new Event(CODE_EVENT));
}

const memoryCodes = new Map<string, string>();

function subscribeToCodes(onChange: () => void) {
  window.addEventListener(CODE_EVENT, onChange);
  return () => window.removeEventListener(CODE_EVENT, onChange);
}

function readStored(id: string) {
  try {
    return sessionStorage.getItem(storageKey(id)) ?? memoryCodes.get(id) ?? null;
  } catch {
    return memoryCodes.get(id) ?? null;
  }
}

function parseStored(raw: string | null): StoredCode | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<StoredCode>;
    return typeof value.code === "string" && typeof value.expiresAt === "string" ? { code: value.code, expiresAt: value.expiresAt } : null;
  } catch {
    return null;
  }
}

// The time in whole seconds, ticking each second; 0 on the server, where no code is shown
function subscribeToClock(onTick: () => void) {
  const timer = setInterval(onTick, 1000);
  return () => clearInterval(timer);
}
const nowInSeconds = () => Math.floor(Date.now() / 1000);

const smallButtonClass =
  "cursor-pointer rounded-lg border px-3 py-1.5 text-sm font-bold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60";
const outlineButtonClass = `${smallButtonClass} border-primary/40 text-brand hover:bg-primary/5`;

// A code, to read out or copy: in groups of five, with how long it still works
function CodeBox({ email, code, expiresAt, codeMinutes }: { email: string; code: string; expiresAt: string; codeMinutes: number }) {
  const now = useSyncExternalStore(subscribeToClock, nowInSeconds, () => 0);
  const left = Math.floor(new Date(expiresAt).getTime() / 1000) - now;
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  if (now > 0 && left <= 0) {
    return (
      <p className="mt-2 text-muted-foreground">
        The code has stopped working. Make a new one when they&apos;re ready to accept: it works for {codeMinutes} minutes.
      </p>
    );
  }

  return (
    <div className="mt-3 rounded-xl border border-primary/40 bg-primary/5 p-4">
      <p className="text-sm">Give this code to {email} yourself (not by email). They enter it on the invitation page. Only you can see it.</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <code aria-label={`Code: ${code.split("").join(" ")}`} className="font-mono text-lg font-bold tracking-widest text-brand select-all">
          {code.match(/.{1,5}/g)?.join(" ")}
        </code>
        <button
          type="button"
          className={`${outlineButtonClass} flex items-center gap-1.5`}
          onClick={() => {
            void navigator.clipboard?.writeText(code).then(
              () => setCopied(true),
              () => setCopied(false),
            );
          }}
        >
          {copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <p className="mt-2 text-xs text-muted-foreground" aria-live="off">
        Works once, for {countdownText(left)} more.
      </p>
    </div>
  );
}

// One invitation waiting, with what the viewer can do with it. The dates come formatted from the server.
export function InviteItem({
  invite,
  roleText,
  sentText,
  linkText,
  codeMinutes,
}: {
  invite: TeamInvite;
  roleText: string;
  sentText: string;
  linkText: string;
  codeMinutes: number;
}) {
  const router = useRouter();
  const stored = parseStored(
    useSyncExternalStore(
      subscribeToCodes,
      () => readStored(invite.id),
      () => null,
    ),
  );
  // The code this tab was given, while it's still the invitation's code
  const code = stored && invite.codeWorks && stored.expiresAt === invite.codeExpiresAt ? stored : null;
  const [busy, setBusy] = useState<"code" | "email" | "cancel" | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const working = busy !== null || pending;

  async function act(kind: "code" | "email" | "cancel") {
    setBusy(kind);
    setError(null);
    setNotice(null);
    const { status, data } =
      kind === "cancel"
        ? await sendJson(`/api/admin/team/invites/${invite.id}`, "DELETE")
        : await sendJson<{ code: string; codeExpiresAt: string }>(`/api/admin/team/invites/${invite.id}`, "POST", { action: kind });
    setBusy(null);
    setConfirming(false);
    if (status === 200) {
      if (kind === "code" && typeof data.code === "string" && typeof data.codeExpiresAt === "string") {
        rememberCode(invite.id, data.code, data.codeExpiresAt);
      }
      if (kind === "email") setNotice(`Emailed ${invite.email} again. The link in the last email no longer works.`);
    } else {
      setError(data.error ?? GENERIC_ERROR);
    }
    if (status === 200 || status === 404) startTransition(() => router.refresh());
  }

  return (
    <li className="px-4 py-4 text-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <span className="block truncate font-bold">{invite.email}</span>
          <span className="block">{roleText}</span>
          <span className="block text-muted-foreground">{sentText}</span>
          <span className={`block ${invite.linkWorks ? "text-muted-foreground" : "text-destructive"}`}>{linkText}</span>
          {!invite.emailed && <span className="block text-destructive">The email couldn&apos;t be sent. Email it again.</span>}
        </div>
        {invite.canHandle && (
          <div className="flex flex-wrap items-center gap-2 sm:justify-end">
            {confirming ? (
              <div role="group" aria-labelledby={`call-off-${invite.id}`} className="flex flex-wrap items-center gap-2">
                <span id={`call-off-${invite.id}`} className="font-bold">
                  Call off this invitation?
                </span>
                <button
                  type="button"
                  className={`${dangerButtonClass} h-9 px-3 text-sm`}
                  disabled={working}
                  autoFocus
                  onClick={() => void act("cancel")}
                >
                  {busy === "cancel" ? "Calling off…" : "Yes, call off"}
                </button>
                <button
                  type="button"
                  className={outlineButtonClass}
                  disabled={working}
                  onClick={() => {
                    setConfirming(false);
                    requestAnimationFrame(() => cancelRef.current?.focus());
                  }}
                >
                  Keep it
                </button>
              </div>
            ) : (
              <>
                {invite.mine && invite.linkWorks && (
                  <button type="button" className={outlineButtonClass} disabled={working} onClick={() => void act("code")}>
                    {busy === "code" ? "Making…" : "New code"}
                  </button>
                )}
                <button type="button" className={outlineButtonClass} disabled={working} onClick={() => void act("email")}>
                  {busy === "email" ? "Sending…" : "Email again"}
                </button>
                <button
                  ref={cancelRef}
                  type="button"
                  className={`${smallButtonClass} border-destructive/50 text-destructive hover:bg-destructive/5`}
                  disabled={working}
                  aria-label={`Call off the invitation to ${invite.email}`}
                  onClick={() => setConfirming(true)}
                >
                  Call off
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {invite.mine && code ? (
        <CodeBox email={invite.email} code={code.code} expiresAt={code.expiresAt} codeMinutes={codeMinutes} />
      ) : invite.mine ? (
        <p className="mt-2 text-muted-foreground">
          {invite.linkWorks
            ? invite.codeWorks
              ? "A code is out, but it's hidden once you leave the page. Make a new one to see it: the old one stops working."
              : `No code works now. Make a new one when they're ready to accept: it works for ${codeMinutes} minutes.`
            : "Email it again for a new link, then make a code."}
        </p>
      ) : (
        <p className="mt-2 text-muted-foreground">Only {invite.invitedBy}, who sent it, can see its codes.</p>
      )}

      {notice && (
        <p role="status" className="mt-2 font-bold text-brand">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-destructive">
          {error}
        </p>
      )}
    </li>
  );
}
