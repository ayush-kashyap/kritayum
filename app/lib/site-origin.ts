import "server-only";
import { headers } from "next/headers";

// The site's address, for the links in emails: SITE_URL when it's set (like https://kritayum.in),
// otherwise the address this request came to. null when neither is known: the email then has no link.
export async function siteOrigin() {
  const configured = process.env.SITE_URL?.trim().replace(/\/+$/, "");
  if (configured) return configured;
  try {
    const list = await headers();
    const host = list.get("host");
    if (!host) return null;
    const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
    const protocol = list.get("x-forwarded-proto")?.split(",")[0].trim() || (local ? "http" : "https");
    return `${protocol}://${host}`;
  } catch {
    return null;
  }
}
