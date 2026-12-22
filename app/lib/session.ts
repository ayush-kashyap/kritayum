import "server-only";
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { cache } from "react";
import type { Types } from "mongoose";
import { isDatabaseUnavailable, requireDatabase } from "@/app/lib/db";
import { hashToken, SESSION_COOKIE as COOKIE_NAME } from "@/app/lib/session-token";
import { SessionModel } from "@/app/models/session";
import { UserModel } from "@/app/models/user";

const SESSION_DAYS = 30;

export async function createSession(userId: Types.ObjectId) {
  await requireDatabase();
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await SessionModel.create({ tokenHash: hashToken(token), user: userId, expiresAt });

  (await cookies()).set(COOKIE_NAME, token, {
    httpOnly: true,
    // HTTPS only once deployed; plain http://localhost keeps working in development
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

// Cached for the request, so several components asking for the user cost one lookup.
// The session and its customer come back together in one trip to the database.
export const getCurrentUser = cache(async () => {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!token) return null;

  await requireDatabase();
  const [session] = await SessionModel.aggregate<{ user: Record<string, unknown>[] }>([
    // MongoDB removes expired sessions up to a minute late, so the time is checked as well
    { $match: { tokenHash: hashToken(token), expiresAt: { $gt: new Date() } } },
    { $limit: 1 },
    { $lookup: { from: UserModel.collection.collectionName, localField: "user", foreignField: "_id", as: "user" } },
    { $project: { user: 1 } },
  ]);
  const user = session?.user[0];
  // A full document, so account changes can be saved straight back
  return user ? UserModel.hydrate(user) : null;
});

// Whether the browser has a session cookie, without asking the database. Good enough for
// choosing which link to show; pages that show account details check the session properly.
export async function hasSessionCookie() {
  return (await cookies()).has(COOKIE_NAME);
}

// Whether someone is signed in. A database outage counts as signed out, so pages like
// the sign-in page still work instead of failing.
export async function isSignedIn() {
  try {
    return Boolean(await getCurrentUser());
  } catch (error) {
    if (isDatabaseUnavailable(error)) return false;
    throw error;
  }
}

export async function deleteSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (token) {
    await requireDatabase();
    await SessionModel.deleteOne({ tokenHash: hashToken(token) });
  }
  cookieStore.delete(COOKIE_NAME);
}
