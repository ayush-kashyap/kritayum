// A random id kept in a cookie, so the limits on codes and sign-in tries (lib/rate-limit.ts) count
// each browser on its own, rather than everyone who shares a network. It says nothing about the
// person, isn't linked to the account, and isn't used for anything else. Set by proxy.ts on the
// first page load.

export const DEVICE_COOKIE = "kritayum_device";

export const DEVICE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: 365 * 24 * 60 * 60,
};

const DEVICE_ID = /^[A-Za-z0-9_-]{32}$/;

// 24 random bytes, as 32 URL-safe characters
export function newDeviceId() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_");
}

export const isDeviceId = (value: string | undefined): value is string => value !== undefined && DEVICE_ID.test(value);
