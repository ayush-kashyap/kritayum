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

// Sent at once while the database is down. Retry-After tells clients when it's worth trying again.
export function unavailableResponse(error: string) {
  return Response.json({ error, reason: "unavailable" }, { status: 503, headers: { "Retry-After": "30" } });
}

// Sent when a code can't go out yet: one a minute, five an hour for each email address
export function tooManyCodesResponse(reason: "wait" | "hourly-limit", retryAfterSeconds: number) {
  const error =
    reason === "wait"
      ? `Wait ${retryAfterSeconds} seconds before asking for another code`
      : "Too many codes were sent to this email. Try again later.";
  return Response.json(
    { error, reason, retryAfterSeconds },
    { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } },
  );
}

// The answer to a wrong or used-up code, in the shape the code forms expect
export function codeProblemResponse(check: { result: "wrong"; triesLeft: number } | { result: "expired" }) {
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
