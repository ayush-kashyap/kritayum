// Where to send a customer after signing in, from the ?next= part of a sign-in link.
// Only paths on this site are allowed, so a link like /login?next=https://evil.example
// can't send someone to another website after they sign in.
export function safeReturnPath(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/")) return "/";
  try {
    // Reading it as a URL also catches tricks browsers treat as another site, like //evil.example or /\evil.example
    const url = new URL(value, "http://kritayum.local");
    if (url.origin !== "http://kritayum.local") return "/";
    // Going back to the sign-in page itself, or to an API route, makes no sense after signing in
    if (url.pathname === "/login" || url.pathname.startsWith("/api/")) return "/";
    return url.pathname + url.search + url.hash;
  } catch {
    return "/";
  }
}

// The sign-in link for a page, so signing in returns the customer to it
export function loginPathFor(returnPath: string) {
  return returnPath === "/" ? "/login" : `/login?next=${encodeURIComponent(returnPath)}`;
}
