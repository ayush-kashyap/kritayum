import "server-only";

// Kept apart from admin.ts, which needs next/headers, so proxy.ts can use it too

// Where the admin panel lives
export const ADMIN_PATH = "/v1/admin";

// Who may use the admin panel: the email addresses in ADMIN_EMAILS, separated by commas, such as
// ADMIN_EMAILS=owner@example.com,manager@example.com in .env.local. Admins sign in like customers,
// with a code sent to that address. With ADMIN_EMAILS unset, nobody can open the panel.
export function isAdminEmail(email: string) {
  const admins = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((address) => address.trim().toLowerCase())
    .filter(Boolean);
  return admins.includes(email.trim().toLowerCase());
}

export function isAdminPath(pathname: string) {
  return pathname === ADMIN_PATH || pathname.startsWith(`${ADMIN_PATH}/`);
}
