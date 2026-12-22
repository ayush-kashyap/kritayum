import "server-only";
import type { mongo } from "mongoose";
import { requireDatabase } from "@/app/lib/db";
import { RateLimitModel } from "@/app/models/rate-limit";

export type RateLimitResult = { allowed: true } | { allowed: false; retryAfterSeconds: number };

// The records as the update below leaves them. Their ids are text, not the usual ObjectIds.
type RateLimitRecord = { _id: string; hits: Date[]; allowed: boolean; purgeAt: Date };

// Counts one request for `key` (an IP address) and says whether it's allowed: at most `limit`
// in any `windowMs`, counted over a sliding window. The check and the count are one atomic
// update in MongoDB, so requests arriving together can't slip past the limit, and every server
// instance shares the same count.
export async function takeRateLimit(action: string, key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
  await requireDatabase();
  const now = new Date();
  const records = RateLimitModel.collection as unknown as mongo.Collection<RateLimitRecord>;
  const record = await records.findOneAndUpdate(
    { _id: `${action}:${key}` },
    [
      // Forgets requests older than the window
      {
        $set: {
          hits: { $filter: { input: { $ifNull: ["$hits", []] }, cond: { $gt: ["$$this", new Date(now.getTime() - windowMs)] } } },
        },
      },
      { $set: { allowed: { $lt: [{ $size: "$hits" }, limit] } } },
      // Only an allowed request counts, so waiting is enough to be let in again
      {
        $set: {
          hits: { $cond: ["$allowed", { $concatArrays: ["$hits", [now]] }, "$hits"] },
          purgeAt: new Date(now.getTime() + windowMs),
        },
      },
    ],
    { upsert: true, returnDocument: "after" },
  );

  if (record?.allowed) return { allowed: true };
  // The oldest request in the window is the next to leave it
  const oldest = record?.hits[0];
  const waitMs = oldest ? oldest.getTime() + windowMs - now.getTime() : windowMs;
  return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil(waitMs / 1000)) };
}
