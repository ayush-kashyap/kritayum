import "server-only";
import { createHash } from "node:crypto";
import { requireDatabase } from "@/app/lib/db";
import { SessionModel } from "@/app/models/session";

// Kept apart from session.ts, which needs next/headers, so proxy.ts can use it too

export const SESSION_COOKIE = "kritayum_session";

// Only this hash is stored, so a leaked database can't be used to sign in
export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

// The session a cookie's token belongs to, or null when it doesn't exist or has run out.
// MongoDB removes expired sessions up to a minute late, so the time is checked as well.
export async function findSession(token: string) {
  await requireDatabase();
  return SessionModel.findOne({ tokenHash: hashToken(token), expiresAt: { $gt: new Date() } }).lean();
}
