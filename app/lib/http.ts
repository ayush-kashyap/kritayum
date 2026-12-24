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

// The visitor's IP address, for limits per address. Vercel replaces x-forwarded-for with the
// real address. Behind no proxy, Next.js keeps whatever the visitor sends there, so a host that
// doesn't set this header lets visitors pick their own address and dodge the limits.
export function clientIp(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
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

// Sent when a code can't go out (see lib/code-guard.ts): the network must wait, has had 3 in the
// last 5 minutes, or is blocked. codeSent says the address already has a code it can use.
export function codeNotSentResponse({ reason, retryAfterSeconds, codeSent }: {
  reason: "wait" | "too-many" | "blocked";
  retryAfterSeconds: number;
  codeSent: boolean;
}) {
  if (reason === "blocked") {
    return Response.json(
      {
        error: `We can't send codes to your network any more, after too many were asked for in a row. Sign in with your password, or write to ${SUPPORT_EMAIL}.`,
        reason,
      },
      { status: 403 },
    );
  }
  const error =
    reason === "wait"
      ? `Wait ${waitText(retryAfterSeconds)} before asking for another code.`
      : `Too many codes were asked for from your network. Try again in ${waitText(retryAfterSeconds)}.`;
  return Response.json(
    { error, reason: reason === "wait" ? "wait" : "too-many-requests", retryAfterSeconds, codeSent },
    { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } },
  );
}

// The answer once a code has gone out: when another can be asked for, and how many more can be
export function codeSentResponse({ resendInSeconds, codesLeft }: { resendInSeconds: number; codesLeft: number }, expiresInMinutes: number) {
  return Response.json({ status: "sent", expiresInMinutes, resendInSeconds, codesLeft });
}

// The answer to a wrong or used-up code, in the shape the code forms expect
export function codeProblemResponse(
  check: { result: "wrong"; triesLeft: number } | { result: "expired" } | { result: "locked"; retryAfterSeconds: number },
) {
  if (check.result === "locked") {
    const wait = waitText(check.retryAfterSeconds);
    return tooManyRequests(check.retryAfterSeconds, `Too many wrong codes were entered for this email. For your safety, try again in ${wait}.`, "too-many-tries");
  }
  if (check.result === "wrong") {
    return Response.json(
      { error: "That code isn't right", reason: "wrong-code", triesLeft: check.triesLeft },
      { status: 400 },
    );
  }
  return Response.json(
    { error: "This code has expired or was already used. Ask for a new one.", reason: "expired-code" },
    { status: 400 },
  );
}
