import "server-only";
import type { mongo } from "mongoose";
import { isDuplicateKeyError, requireDatabase } from "@/app/lib/db";
import { CodeSenderModel } from "@/app/models/code-sender";

// The limits on emailing codes (to sign up, reset a password, change an email address or delete
// an account), counted per network rather than per email address:
// - 3 codes in any 5 minutes;
// - a wait between codes that starts at a minute and doubles with every resend: 1, 2, 4, 8, 16 minutes;
// - 6 codes in a row (the first and 5 resends). Asking for a 6th resend blocks the network for good,
//   until an admin lifts it in Settings.
// A code entered correctly from the network, or a quiet day, starts the row again.

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

export const CODE_SENDING = {
  perWindow: 3,
  windowMs: 5 * MINUTE,
  firstWaitSeconds: 60,
  codesInARow: 6,
  quietMs: DAY,
};

type SenderRecord = {
  _id: string;
  sends: Date[];
  streak: number;
  lastSentAt?: Date;
  blockedAt?: Date;
  blockedNote?: string;
  purgeAt?: Date;
};

// What to put back if the code doesn't go out after all
export type Reservation = { network: string; sentAt: Date; before: SenderRecord | null };

export type SendCheck =
  // waitSeconds before the next code can be asked for; codesLeft that can be, before the network is blocked
  | { allowed: true; reservation: Reservation; waitSeconds: number; codesLeft: number }
  | { allowed: false; reason: "wait" | "too-many" | "blocked"; retryAfterSeconds: number };

const records = () => CodeSenderModel.collection as unknown as mongo.Collection<SenderRecord>;

// The wait after the nth code in a row: a minute after the first, twice as long after each one since
export const waitAfter = (streak: number) => CODE_SENDING.firstWaitSeconds * 2 ** Math.max(0, streak - 1);

// Says whether the network may have another code now, and if so counts it. The count is written
// only if no other request counted one since this read, so codes asked for together can't get
// past the limits.
export async function reserveCodeSend(network: string): Promise<SendCheck> {
  await requireDatabase();
  const now = new Date();
  const record = await records().findOne({ _id: network });
  if (record?.blockedAt) return { allowed: false, reason: "blocked", retryAfterSeconds: 0 };

  const quiet = !record?.lastSentAt || now.getTime() - record.lastSentAt.getTime() >= CODE_SENDING.quietMs;
  const streak = quiet ? 0 : record.streak;
  if (streak > 0 && record?.lastSentAt) {
    const waitMs = record.lastSentAt.getTime() + waitAfter(streak) * 1000 - now.getTime();
    if (waitMs > 0) return { allowed: false, reason: "wait", retryAfterSeconds: Math.ceil(waitMs / 1000) };
  }
  if (streak >= CODE_SENDING.codesInARow) {
    await records().updateOne(
      { _id: network, blockedAt: { $exists: false } },
      { $set: { blockedAt: now, blockedNote: `Asked for a resend after ${streak} codes in a row` }, $unset: { purgeAt: "" } },
    );
    return { allowed: false, reason: "blocked", retryAfterSeconds: 0 };
  }
  // Kept when the row starts again after a code is entered, so the 5-minute limit still holds
  const recent = (record?.sends ?? []).filter((at) => now.getTime() - at.getTime() < CODE_SENDING.windowMs);
  if (recent.length >= CODE_SENDING.perWindow) {
    const waitMs = recent[0].getTime() + CODE_SENDING.windowMs - now.getTime();
    return { allowed: false, reason: "too-many", retryAfterSeconds: Math.max(1, Math.ceil(waitMs / 1000)) };
  }

  const next = { sends: [...recent, now], streak: streak + 1, lastSentAt: now, purgeAt: new Date(now.getTime() + CODE_SENDING.quietMs) };
  const busy: SendCheck = { allowed: false, reason: "wait", retryAfterSeconds: CODE_SENDING.firstWaitSeconds };
  if (record) {
    const { modifiedCount } = await records().updateOne(
      { _id: network, lastSentAt: record.lastSentAt ?? { $exists: false }, blockedAt: { $exists: false } },
      { $set: next },
    );
    if (modifiedCount === 0) return busy;
  } else {
    try {
      await records().insertOne({ _id: network, ...next });
    } catch (error) {
      if (isDuplicateKeyError(error)) return busy;
      throw error;
    }
  }
  return {
    allowed: true,
    reservation: { network, sentAt: now, before: record },
    waitSeconds: waitAfter(next.streak),
    codesLeft: CODE_SENDING.codesInARow - next.streak,
  };
}

// Takes a counted code back when it didn't go out, so a failed email costs nothing
export async function releaseCodeSend({ network, sentAt, before }: Reservation) {
  if (!before) {
    await records().deleteOne({ _id: network, lastSentAt: sentAt });
    return;
  }
  const { sends, streak, lastSentAt, purgeAt } = before;
  await records().updateOne({ _id: network, lastSentAt: sentAt }, { $set: { sends, streak, ...(lastSentAt ? { lastSentAt } : {}), ...(purgeAt ? { purgeAt } : {}) } });
}

// Someone entered a right code from this network: their next code waits a minute again, and the
// row of codes starts over. A blocked network stays blocked.
export async function clearCodeStreak(network: string) {
  await records().updateOne({ _id: network, blockedAt: { $exists: false } }, { $set: { streak: 0 } });
}

export type BlockedNetwork = { network: string; blockedAt: string; note: string | null };

// The networks blocked from getting codes, newest first, for the admin's Settings
export async function blockedNetworks(): Promise<BlockedNetwork[]> {
  await requireDatabase();
  const rows = await records().find({ blockedAt: { $exists: true } }).sort({ blockedAt: -1 }).limit(500).toArray();
  return rows.map((row) => ({ network: row._id, blockedAt: row.blockedAt!.toISOString(), note: row.blockedNote ?? null }));
}

// Lifts a block, and forgets the network's codes so it starts afresh. false when it wasn't blocked.
export async function unblockNetwork(network: string) {
  await requireDatabase();
  const { deletedCount } = await records().deleteOne({ _id: network, blockedAt: { $exists: true } });
  return deletedCount === 1;
}
