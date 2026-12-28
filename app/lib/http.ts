import { SUPPORT_EMAIL } from "@/app/lib/site";

// Reads a JSON object body, or returns the error response to send instead.
// Requiring the JSON content type also stops other websites from submitting plain HTML forms
// to these routes, because browsers check with the server before sending JSON cross-site.
export async function readJsonBody(request: Request): Promise<Record<string, unknown> | Response> {
  const contentType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    return Response.json({ error: "Send the request body as JSON" }, { status: 415 });
  }

  try {
    const body: unknown = await request.json();
    if (body && typeof body === "object" && !Array.isArray(body)) {
      return body as Record<string, unknown>;
    }
  } catch {
    // Falls through to the error below
  }
  return Response.json({ error: "The request body isn't a valid JSON object" }, { status: 400 });
}

// Whether the browser says another website's page sent the request (a form or a script posting
// here). Browsers set Sec-Fetch-Site themselves, and pages can't change it. Requests without it
// (older browsers) are let through: they still need the session cookie, which browsers don't send
// with other websites' posts (SameSite=Lax). "none" is the visitor's own doing, like a bookmark.
export function fromAnotherSite(requestHeaders: Headers) {
  const site = requestHeaders.get("sec-fetch-site");
  return site !== null && site !== "same-origin" && site !== "none";
}

// The answer to a request another website's page sent
export function crossSiteResponse() {
  return Response.json({ error: "This can only be done on Kritayum's own pages.", reason: "cross-site" }, { status: 403 });
}

// How many proxies in front of the app add to x-forwarded-for, set with TRUSTED_PROXY_HOPS: 1 (the
// default) when only one proxy reaches the app, more behind a CDN that adds its own entry after the
// visitor's (like CloudFront in front of a load balancer)
function proxyHops() {
  const hops = Number(process.env.TRUSTED_PROXY_HOPS);
  return Number.isInteger(hops) && hops >= 1 && hops <= 5 ? hops : 1;
}

// The visitor's IP address, for limits per address. Each proxy adds the address it was connected
// from to the end of x-forwarded-for; anything before the entries they added came from the visitor
// and could be made up, so the entry the first trusted proxy added counts (see proxyHops).
export function clientIp(request: Request) {
  const entries =
    request.headers
      .get("x-forwarded-for")
      ?.split(",")
      .map((part) => part.trim())
      .filter(Boolean) ?? [];
  const forwarded = entries[Math.max(0, entries.length - proxyHops())];
  return forwarded || request.headers.get("x-real-ip")?.trim() || "unknown";
}

// "45 seconds", "3 minutes" or "2 hours", rounded up
export function waitText(seconds: number) {
  const [count, unit] = seconds < 60 ? [seconds, "second"] : seconds < 3600 ? [Math.ceil(seconds / 60), "minute"] : [Math.ceil(seconds / 3600), "hour"];
  return `${count} ${unit}${count === 1 ? "" : "s"}`;
}

// The answer when a rate limit is used up: 429, with Retry-After for clients that wait by themselves
export function tooManyRequests(retryAfterSeconds: number, error: string, reason = "too-many-requests") {
  return Response.json(
    { error, reason, retryAfterSeconds },
    { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } },
  );
}

// Sent at once while the database is down. Retry-After tells clients when it's worth trying again.
export function unavailableResponse(error: string) {
  return Response.json({ error, reason: "unavailable" }, { status: 503, headers: { "Retry-After": "30" } });
}

// Sent when a code can't go out (see sendLoginCode): the resend wait isn't up, 3 were sent in the
// last 5 minutes, or 6 today. codeSent says the address already has a code it can use.
export function codeNotSentResponse({ reason, retryAfterSeconds, codeSent }: {
  reason: "wait" | "too-many" | "daily";
  retryAfterSeconds: number;
  codeSent: boolean;
}) {
  const wait = waitText(retryAfterSeconds);
  const answers = {
    wait: { error: `Wait ${wait} before asking for another code.`, reason: "wait" },
    "too-many": { error: `Too many codes were asked for just now. Try again in ${wait}.`, reason: "too-many-requests" },
    daily: { error: `You've had the most codes we send in a day. Try again in ${wait}, or write to ${SUPPORT_EMAIL}.`, reason: "daily-limit" },
  };
  return Response.json(
    { ...answers[reason], retryAfterSeconds, codeSent },
    { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } },
  );
}

// The answer once a code has gone out: when another can be asked for, and how many more can be today
export function codeSentResponse({ resendInSeconds, codesLeft }: { resendInSeconds: number; codesLeft: number }, expiresInMinutes: number) {
  return Response.json({ status: "sent", expiresInMinutes, resendInSeconds, codesLeft });
}

// The answer to a wrong or used-up code, in the shape the code forms expect. retryAfterSeconds on a
// wrong code: codes can't be entered again until then.
export function codeProblemResponse(
  check:
    | { result: "wrong"; triesLeft: number; retryAfterSeconds?: number }
    | { result: "expired" }
    | { result: "locked"; retryAfterSeconds: number },
) {
  if (check.result === "locked") {
    const wait = waitText(check.retryAfterSeconds);
    return tooManyRequests(check.retryAfterSeconds, `Codes were entered too many times. For your safety, try again in ${wait}.`, "too-many-tries");
  }
  if (check.result === "wrong") {
    return Response.json(
      { error: "That code isn't right", reason: "wrong-code", triesLeft: check.triesLeft, retryAfterSeconds: check.retryAfterSeconds },
      { status: 400 },
    );
  }
  return Response.json(
    { error: "This code has expired or was already used. Ask for a new one.", reason: "expired-code" },
    { status: 400 },
  );
}
