import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import type { HydratedDocument } from "mongoose";
import { fieldErrorsResponse } from "@/app/lib/admin";
import { OBJECT_ID } from "@/app/lib/cart-lines";
import { isDuplicateKeyError, requireDatabase } from "@/app/lib/db";
import {
  emailContentProblems,
  MAX_PEOPLE,
  readAddresses,
  renderComposedEmail,
  type EmailContent,
  type EmailSender,
} from "@/app/lib/emails/composed-email";
import { BATCH_SIZE, emailSenders, resendSettings, sendBatch, type OutgoingEmail } from "@/app/lib/resend";
import { EmailPreferenceModel } from "@/app/models/email-preference";
import { SentEmailModel, type SentEmail } from "@/app/models/sent-email";
import { UserModel } from "@/app/models/user";

// The emails written in the admin panel: who they go to, sending them through Resend, and the
// list of what was sent. The email itself is made in emails/composed-email.ts.

// A send that hasn't moved for this long stopped part way (the server restarted, say), and the
// rest can be sent from the email's page
const STALLED_AFTER_MS = 10 * 60_000;

export const EMAILS_PAGE_SIZE = 20;

// ---------- Reading what the composer sends ----------

const TEXT_KEYS = ["subject", "heading", "message", "buttonLabel", "buttonUrl"] as const;

export function readEmailContent(body: Record<string, unknown>) {
  const content: EmailContent = { subject: "", heading: "", message: "", greeting: true, buttonLabel: "", buttonUrl: "" };
  const fields: Record<string, string> = {};
  for (const key of TEXT_KEYS) {
    const value = body[key];
    if (value === undefined || value === null) continue;
    if (typeof value === "string") content[key] = value.replace(/\r\n?/g, "\n");
    else fields[key] = "Enter it as text";
  }
  if ("greeting" in body) {
    if (typeof body.greeting === "boolean") content.greeting = body.greeting;
    else fields.greeting = "Choose whether it starts with a greeting";
  }
  // Kept as written, without spaces around the ends
  for (const key of TEXT_KEYS) content[key] = key === "message" ? content[key].replace(/^\s*\n|\s+$/g, "") : content[key].trim();
  return { content, fields: { ...emailContentProblems(content), ...fields } };
}

// Which address it's sent from: one of emailSenders(), by its address. Left out, the first (MAIL_FROM).
// null while sending isn't set up.
function readSender(body: Record<string, unknown>): { sender: EmailSender } | { fields: Record<string, string> } | null {
  const senders = emailSenders();
  if (senders.length === 0) return null;
  const { from } = body;
  if (from === undefined || from === null || from === "") return { sender: senders[0] };
  const chosen = typeof from === "string" ? senders.find((sender) => sender.address === from.trim().toLowerCase()) : undefined;
  return chosen ? { sender: chosen } : { fields: { from: "Choose one of the addresses it can be sent from" } };
}

type Person = { email: string; name: string | null; customer: boolean };

// Who it goes to: the addresses typed in, or every customer. Problems come back by field.
async function readAudience(body: Record<string, unknown>): Promise<{ audience: "people" | "customers"; people: Person[] } | { fields: Record<string, string> }> {
  if (body.audience === "customers") {
    const customers = await UserModel.find({}, { email: 1, name: 1 }).sort({ createdAt: 1 }).lean();
    if (customers.length === 0) return { fields: { audience: "There are no customers yet" } };
    return { audience: "customers", people: customers.map((user) => ({ email: user.email, name: user.name, customer: true })) };
  }
  if (body.audience !== "people") return { fields: { audience: "Choose who it goes to" } };
  if (typeof body.people !== "string") return { fields: { people: "Add at least one email address" } };
  const { valid, invalid } = readAddresses(body.people);
  if (invalid.length > 0) {
    const shown = invalid.slice(0, 3).map((word) => `“${word.slice(0, 60)}”`).join(", ");
    return { fields: { people: `${invalid.length === 1 ? "This isn't an email address" : "These aren't email addresses"}: ${shown}${invalid.length > 3 ? ` and ${invalid.length - 3} more` : ""}` } };
  }
  if (valid.length === 0) return { fields: { people: "Add at least one email address" } };
  if (valid.length > MAX_PEOPLE) return { fields: { people: `Send to at most ${MAX_PEOPLE} addresses at once, or choose All customers` } };
  const accounts = await UserModel.find({ email: { $in: valid } }, { email: 1, name: 1 }).lean();
  const names = new Map(accounts.map((user) => [user.email, user.name]));
  return { audience: "people", people: valid.map((email) => ({ email, name: names.get(email) ?? null, customer: names.has(email) })) };
}

// ---------- Unsubscribing ----------

const newToken = () => randomBytes(24).toString("base64url");

// Each address's unsubscribe token, made the first time the shop emails it, and whether it has unsubscribed
async function preferencesFor(emails: string[]) {
  if (emails.length > 0) {
    try {
      await EmailPreferenceModel.bulkWrite(
        emails.map((email) => ({ updateOne: { filter: { email }, update: { $setOnInsert: { email, token: newToken() } }, upsert: true } })),
        { ordered: false },
      );
    } catch (error) {
      // Two sends adding the same address at once: the other one made it, which is just as good
      const writeErrors = (error as { writeErrors?: { code?: number }[] }).writeErrors;
      if (!isDuplicateKeyError(error) && !(writeErrors?.length && writeErrors.every((item) => item.code === 11000))) throw error;
    }
  }
  const rows = await EmailPreferenceModel.find({ email: { $in: emails } }, { email: 1, token: 1, unsubscribedAt: 1 }).lean();
  return new Map(rows.map((row) => [row.email, { token: row.token, unsubscribed: Boolean(row.unsubscribedAt) }]));
}

export async function findPreference(token: string) {
  if (!/^[\w-]{20,64}$/.test(token)) return null;
  await requireDatabase();
  const row = await EmailPreferenceModel.findOne({ token }, { email: 1, unsubscribedAt: 1 }).lean();
  return row && { email: row.email, unsubscribed: Boolean(row.unsubscribedAt) };
}

// Unsubscribes or subscribes again; false when there's no such link
export async function setSubscribed(token: string, subscribed: boolean) {
  if (!/^[\w-]{20,64}$/.test(token)) return false;
  await requireDatabase();
  const update = subscribed ? { $unset: { unsubscribedAt: 1 } } : { $set: { unsubscribedAt: new Date() } };
  // Unsubscribing twice keeps the first date
  const filter = subscribed ? { token } : { token, unsubscribedAt: { $exists: false } };
  const result = await EmailPreferenceModel.updateOne(filter, update);
  return result.matchedCount === 1 || (await EmailPreferenceModel.exists({ token })) !== null;
}

// "asha.rao@gmail.com" as "a•••@gmail.com", for a page anyone holding the link can open
export function maskEmail(email: string) {
  const [local, domain] = email.split("@");
  return `${local.slice(0, 1)}•••@${domain}`;
}

// ---------- Sending ----------

const contentOf = (email: SentEmail): EmailContent => ({
  subject: email.subject,
  heading: email.heading ?? "",
  message: email.message,
  greeting: email.greeting ?? true,
  buttonLabel: email.buttonLabel ?? "",
  buttonUrl: email.buttonUrl ?? "",
});

// The email for one person. No unsubscribe link or List-Unsubscribe headers: they mark it as bulk
// mail, which Gmail files under Promotions. (Earlier links keep working; unsubscribed people are skipped.)
function outgoing(content: EmailContent, from: string, person: Person, tag: string): OutgoingEmail {
  const rendered = renderComposedEmail(content, { name: person.name, customer: person.customer, unsubscribeUrl: null });
  return { from, to: person.email, ...rendered, tags: [{ name: "sent_email", value: tag }] };
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Sends to everyone still waiting, a batch at a time, saving after each batch so the email's page
// always shows how far it got
async function sendToPending(email: HydratedDocument<SentEmail>) {
  email.attempts = (email.attempts ?? 0) + 1;
  email.status = "sending";
  await email.save();

  const waiting = email.recipients.filter((person) => person.status === "pending");
  // Someone may have unsubscribed since the first try
  const preferences = await preferencesFor(waiting.map((person) => person.email));
  const ready = waiting.filter((person) => {
    if (!preferences.get(person.email)?.unsubscribed) return true;
    person.status = "skipped";
    person.error = "Unsubscribed";
    return false;
  });
  const content = contentOf(email);
  // Emails sent before the sender could be chosen went from MAIL_FROM
  const from = email.from || emailSenders()[0].from;

  for (let start = 0; start < ready.length; start += BATCH_SIZE) {
    const batch = ready.slice(start, start + BATCH_SIZE);
    if (start > 0) await wait(150);
    const result = await sendBatch(
      batch.map((person) =>
        outgoing(content, from, { email: person.email, name: person.name ?? null, customer: person.customer ?? false }, email.id),
      ),
      `sent-email-${email.id}-${email.attempts}-${start / BATCH_SIZE}`,
    );
    if (result.ok) {
      batch.forEach((person, index) => {
        person.status = "sent";
        person.resendId = result.ids[index] || undefined;
        person.error = undefined;
      });
    } else {
      const left = result.stop ? ready.slice(start) : batch;
      for (const person of left) {
        person.status = "failed";
        person.error = result.error;
      }
    }
    await email.save();
    if (!result.ok && result.stop) break;
  }

  const counts = countRecipients(email.recipients);
  email.status = counts.failed + counts.pending === 0 ? "sent" : counts.sent === 0 ? "failed" : "partial";
  await email.save();
}

function countRecipients(recipients: { status?: string | null }[]) {
  const counts = { total: recipients.length, sent: 0, failed: 0, skipped: 0, pending: 0 };
  for (const { status } of recipients) {
    if (status === "sent" || status === "failed" || status === "skipped" || status === "pending") counts[status] += 1;
  }
  return counts;
}

const notSetUpResponse = () =>
  Response.json(
    { error: "Email sending isn't set up. Add RESEND_API_KEY and MAIL_FROM to the settings.", reason: "not-set-up" },
    { status: 503 },
  );

// Makes the email, then sends it. The answer comes once it's all sent, with what happened.
export async function createAndSend(body: Record<string, unknown>, sentBy: string) {
  const { content, fields } = readEmailContent(body);
  await requireDatabase();
  const who = await readAudience(body);
  const sender = readSender(body);
  const problems = { ...("fields" in who ? who.fields : {}), ...(sender && "fields" in sender ? sender.fields : {}), ...fields };
  if (Object.keys(problems).length > 0) return fieldErrorsResponse(problems);
  if (!sender || "fields" in sender) return notSetUpResponse();
  if ("fields" in who) return fieldErrorsResponse(who.fields);

  const clientKey = typeof body.clientKey === "string" && /^[\w-]{8,64}$/.test(body.clientKey) ? body.clientKey : undefined;
  // Sent already (a second click, or a request tried again): the same email, not a second one
  if (clientKey) {
    const existing = await SentEmailModel.findOne({ clientKey });
    if (existing) return Response.json({ email: toSummary(existing.toObject()) });
  }

  const preferences = await preferencesFor(who.people.map((person) => person.email));
  if (who.people.every((person) => preferences.get(person.email)?.unsubscribed)) {
    const field = who.audience === "customers" ? "audience" : "people";
    return fieldErrorsResponse({ [field]: who.people.length === 1 ? "They've unsubscribed from these emails" : "Everyone here has unsubscribed from these emails" });
  }

  let email: HydratedDocument<SentEmail>;
  try {
    email = await SentEmailModel.create({
      ...content,
      from: sender.sender.from,
      audience: who.audience,
      sentBy,
      clientKey,
      recipients: who.people.map((person) => ({
        ...person,
        name: person.name ?? undefined,
        ...(preferences.get(person.email)?.unsubscribed ? { status: "skipped", error: "Unsubscribed" } : { status: "pending" }),
      })),
    });
  } catch (error) {
    if (clientKey && isDuplicateKeyError(error)) {
      const existing = await SentEmailModel.findOne({ clientKey });
      if (existing) return Response.json({ email: toSummary(existing.toObject()) });
    }
    throw error;
  }
  await sendToPending(email);
  return Response.json({ email: toSummary(email.toObject()) }, { status: 201 });
}

// Sends again to the people it didn't reach: those it failed for, and any left when a send stopped part way
export async function sendToTheRest(id: string) {
  if (!OBJECT_ID.test(id)) return notFoundResponse();
  await requireDatabase();
  if (!resendSettings()) return notSetUpResponse();
  // Only one send at a time for each email: this claims it, unless a send is under way
  const claimed = await SentEmailModel.findOneAndUpdate(
    {
      _id: id,
      $or: [{ status: { $ne: "sending" } }, { updatedAt: { $lt: new Date(Date.now() - STALLED_AFTER_MS) } }],
      recipients: { $elemMatch: { status: { $in: ["failed", "pending"] } } },
    },
    { $set: { status: "sending" } },
    { returnDocument: "after" },
  );
  if (!claimed) {
    const email = await SentEmailModel.findById(id, { status: 1, updatedAt: 1 }).lean();
    if (!email) return notFoundResponse();
    return Response.json(
      email.status === "sending"
        ? { error: "It's still sending. Wait for it to finish.", reason: "sending" }
        : { error: "Everyone it can go to has been sent it.", reason: "nothing-left" },
      { status: 409 },
    );
  }
  for (const person of claimed.recipients) {
    if (person.status === "failed") {
      person.status = "pending";
      person.error = undefined;
    }
  }
  await sendToPending(claimed);
  return Response.json({ email: toSummary(claimed.toObject()) });
}

// A copy for the admin to check, marked [Test]. It's not kept in the list of sent emails.
export async function sendTestEmail(body: Record<string, unknown>, admin: { email: string; name: string }) {
  const { content, fields } = readEmailContent(body);
  const sender = readSender(body);
  const problems = { ...(sender && "fields" in sender ? sender.fields : {}), ...fields };
  if (Object.keys(problems).length > 0) return fieldErrorsResponse(problems);
  if (!sender || "fields" in sender) return notSetUpResponse();
  await requireDatabase();
  const email = outgoing(content, sender.sender.from, { email: admin.email, name: admin.name, customer: true }, "test");
  const result = await sendBatch([{ ...email, subject: `[Test] ${email.subject}` }], `test-email-${randomUUID()}`);
  if (!result.ok) return Response.json({ error: result.error, reason: "send-failed" }, { status: 502 });
  return Response.json({ sentTo: admin.email });
}

export function notFoundResponse() {
  return Response.json({ error: "This email isn't in the list any more.", reason: "not-found" }, { status: 404 });
}

// ---------- The list and the email's page ----------

type SentEmailRow = SentEmail & { _id: unknown; createdAt: Date; updatedAt: Date };

function toSummary(row: SentEmailRow | (Omit<SentEmailRow, "recipients"> & { counts: ReturnType<typeof countRecipients> })) {
  const counts = "counts" in row ? row.counts : countRecipients(row.recipients);
  const stalled = row.status === "sending" && Date.now() - new Date(row.updatedAt).getTime() > STALLED_AFTER_MS;
  return {
    id: String(row._id),
    subject: row.subject,
    audience: row.audience as "people" | "customers",
    status: stalled ? ("stalled" as const) : (row.status as SentEmail["status"]),
    sentBy: row.sentBy,
    createdAt: new Date(row.createdAt).toISOString(),
    ...counts,
  };
}

export type SentEmailSummary = ReturnType<typeof toSummary>;

const countOf = (status: string) => ({ $size: { $filter: { input: "$recipients", cond: { $eq: ["$$this.status", status] } } } });

export async function listSentEmails(page: number) {
  await requireDatabase();
  const total = await SentEmailModel.countDocuments();
  const pageCount = Math.max(1, Math.ceil(total / EMAILS_PAGE_SIZE));
  const shownPage = Math.min(Math.max(1, page), pageCount);
  const rows = await SentEmailModel.aggregate<Omit<SentEmailRow, "recipients"> & { counts: ReturnType<typeof countRecipients> }>([
    { $sort: { createdAt: -1, _id: -1 } },
    { $skip: (shownPage - 1) * EMAILS_PAGE_SIZE },
    { $limit: EMAILS_PAGE_SIZE },
    {
      $project: {
        subject: 1,
        audience: 1,
        status: 1,
        sentBy: 1,
        createdAt: 1,
        updatedAt: 1,
        counts: { total: { $size: "$recipients" }, sent: countOf("sent"), failed: countOf("failed"), skipped: countOf("skipped"), pending: countOf("pending") },
      },
    },
  ]);
  return { emails: rows.map(toSummary), total, page: shownPage, pageCount };
}

export async function findSentEmail(id: string) {
  if (!OBJECT_ID.test(id)) return null;
  await requireDatabase();
  const row = await SentEmailModel.findById(id).lean<SentEmailRow>();
  if (!row) return null;
  return {
    ...toSummary(row),
    content: contentOf(row),
    // null for emails sent before the sender could be chosen, which went from MAIL_FROM
    from: row.from || null,
    recipients: row.recipients.map((person) => ({
      email: person.email,
      name: person.name ?? null,
      customer: person.customer ?? false,
      status: person.status as "pending" | "sent" | "failed" | "skipped",
      error: person.error ?? null,
    })),
  };
}

export type SentEmailDetails = NonNullable<Awaited<ReturnType<typeof findSentEmail>>>;

// How many customers "All customers" reaches, and how many of them have unsubscribed
export async function audienceCounts() {
  await requireDatabase();
  const unsubscribed = await EmailPreferenceModel.find({ unsubscribedAt: { $exists: true } }, { email: 1 }).lean();
  const [customers, unsubscribedCustomers] = await Promise.all([
    UserModel.countDocuments(),
    unsubscribed.length ? UserModel.countDocuments({ email: { $in: unsubscribed.map((row) => row.email) } }) : 0,
  ]);
  return { customers, unsubscribedCustomers };
}

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Customers whose name or email has these words, for adding them to "To"
export async function searchCustomers(query: string) {
  const words = query.trim().slice(0, 100);
  if (!words) return [];
  await requireDatabase();
  const pattern = new RegExp(escapeRegex(words), "i");
  const users = await UserModel.find({ $or: [{ name: pattern }, { email: pattern }] }, { email: 1, name: 1 }).sort({ name: 1 }).limit(8).lean();
  const unsubscribed = new Set(
    (await EmailPreferenceModel.find({ email: { $in: users.map((user) => user.email) }, unsubscribedAt: { $exists: true } }, { email: 1 }).lean()).map(
      (row) => row.email,
    ),
  );
  return users.map((user) => ({ email: user.email, name: user.name, unsubscribed: unsubscribed.has(user.email) }));
}
