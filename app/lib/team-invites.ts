import "server-only";
import { createHash, randomBytes, randomInt } from "node:crypto";
import type { Staff } from "@/app/lib/admin";
import { staffRoleFor } from "@/app/lib/admin-access";
import { OBJECT_ID } from "@/app/lib/cart-lines";
import { isDuplicateKeyError, requireDatabase } from "@/app/lib/db";
import { renderTeamEmail } from "@/app/lib/emails/team-email";
import { sendEmail, senderAddress } from "@/app/lib/mail";
import { accountLimit, LIMITS } from "@/app/lib/rate-limit";
import { SUPPORT_EMAIL } from "@/app/lib/site";
import { siteOrigin } from "@/app/lib/site-origin";
import { canManage, isGrantableRole, ROLES, rolesGivenBy, type GrantableRole } from "@/app/lib/staff-roles";
import { StaffChangeModel } from "@/app/models/staff-change";
import { StaffInviteModel } from "@/app/models/staff-invite";
import { StaffMemberModel } from "@/app/models/staff-member";
import { UserModel } from "@/app/models/user";

// Invitations to the admin panel's team. Giving someone a role, or a higher one, doesn't give it
// straight away: it emails them a link (an invitation when they have no account, or a note that
// they've been added or given a new role when they do), and shows the person who invited them a
// code. They get the role only once they open the link, signed in with the invited address, and
// enter that code. Each code is 15 letters and digits, made afresh for every invitation, works once
// and for 15 minutes, and only the person who sent the invitation ever sees it. Codes and link
// tokens are saved hashed, so the database alone can't accept an invitation.

export const CODE_LENGTH = 15;
export const CODE_MINUTES = 15;
const LINK_DAYS = 7;
const MAX_CODE_TRIES = 5;
const DAY_MS = 24 * 60 * 60 * 1000;
// Letters and digits that can't be mistaken for each other when read out: no I, O, 0 or 1
const CODE_CHARACTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_SHAPE = new RegExp(`^[${CODE_CHARACTERS}]{${CODE_LENGTH}}$`);

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

// What someone typed as a code, in capitals, without the spaces or dashes it may be shown with
export const tidyCode = (value: unknown) => (typeof value === "string" ? value.toUpperCase().replace(/[\s-]/g, "") : "");

function freshCode() {
  let code = "";
  for (let index = 0; index < CODE_LENGTH; index++) code += CODE_CHARACTERS[randomInt(CODE_CHARACTERS.length)];
  const expiresAt = new Date(Date.now() + CODE_MINUTES * 60_000);
  return { code, expiresAt, fields: { codeHash: sha256(code), codeExpiresAt: expiresAt, codeTries: 0 } };
}

function freshToken() {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + LINK_DAYS * DAY_MS);
  return { token, fields: { tokenHash: sha256(token), tokenExpiresAt: expiresAt, purgeAt: new Date(expiresAt.getTime() + 7 * DAY_MS) } };
}

// Who did something, as the history and invitations note it: "super-admin:manager" for a super
// admin viewing the panel as Manager
export const actorRole = (actor: Staff) => (actor.role === actor.realRole ? actor.role : `${actor.realRole}:${actor.role}`);

const personText = (name: string | null | undefined, email: string) => (name?.trim() ? `${name.trim()} (${email})` : email);

const dayText = (at: Date) =>
  new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(at);

const errorResponse = (status: number, error: string, reason: string) => Response.json({ error, reason }, { status });

type InviteRecord = {
  _id: unknown;
  email: string;
  role: string;
  from?: string | null;
  invitedBy: string;
  invitedByName?: string | null;
  tokenExpiresAt: Date;
};

// Emails the invitation's link. Returns whether it went: a failure is logged, and the invitation
// stays, to be emailed again from the Team page.
async function emailInvite(invite: InviteRecord, token: string) {
  try {
    const origin = await siteOrigin();
    if (!origin || !isGrantableRole(invite.role)) throw new Error("No site address for the invitation's link");
    const account = await UserModel.findOne({ email: invite.email }, { name: 1 }).lean();
    const email = renderTeamEmail({
      kind: invite.from ? "new-role" : account ? "added" : "invite",
      name: account?.name ?? null,
      email: invite.email,
      roleLabel: ROLES[invite.role].label,
      roleDescription: ROLES[invite.role].description,
      invitedBy: personText(invite.invitedByName, invite.invitedBy),
      codeLength: CODE_LENGTH,
      codeMinutes: CODE_MINUTES,
      acceptUrl: `${origin}/team-invite/${token}`,
      linkUntil: dayText(invite.tokenExpiresAt),
      supportEmail: SUPPORT_EMAIL,
    });
    const from = senderAddress() ?? `Kritayum <${SUPPORT_EMAIL}>`;
    await sendEmail({ from, to: invite.email, replyTo: invite.invitedBy, ...email }, `team-invite-${sha256(token).slice(0, 32)}`);
    await StaffInviteModel.updateOne({ _id: invite._id }, { $set: { emailedAt: new Date() } });
    return true;
  } catch (error) {
    console.error(`Couldn't email the team invitation to ${invite.email}:`, error);
    return false;
  }
}

export type IssuedInvite = { id: string; email: string; role: GrantableRole; code: string; codeExpiresAt: string; emailed: boolean };

// Invites someone to a role: to the team (from null) or from the role they have. The caller has
// checked the actor may give it. A problem as a Response when they have an invitation waiting already.
export async function createInvite(actor: Staff, { email, role, from }: { email: string; role: GrantableRole; from: GrantableRole | null }) {
  await requireDatabase();
  const alreadyInvited = () =>
    errorResponse(409, `${email} has an invitation waiting already. Email it again or call it off under Invitations.`, "already-invited");
  if (await StaffInviteModel.exists({ email })) return alreadyInvited();
  const token = freshToken();
  const code = freshCode();
  let invite;
  try {
    invite = await StaffInviteModel.create({
      email,
      role,
      from,
      invitedBy: actor.email,
      invitedByName: actor.name ?? null,
      invitedByRole: actorRole(actor),
      ...token.fields,
      ...code.fields,
    });
  } catch (error) {
    // Two invitations at the same moment
    if (isDuplicateKeyError(error)) return alreadyInvited();
    throw error;
  }
  const emailed = await emailInvite(invite, token.token);
  return { id: String(invite._id), email, role, code: code.code, codeExpiresAt: code.expiresAt.toISOString(), emailed } satisfies IssuedInvite;
}

// Calls off any invitation waiting for this address, as when they're taken off the team or given a
// lower role, which the invitation was based on
export async function dropInvitesFor(email: string) {
  await StaffInviteModel.deleteMany({ email });
}

const inviteGoneResponse = () => errorResponse(404, "This invitation isn't waiting any more.", "not-found");

// Whether the actor can email an invitation again or call it off: whoever sent it, or anyone who can
// give its role (and, for a change of role, manage the role it's from)
const canHandle = (actor: Staff, invite: InviteRecord) =>
  invite.invitedBy === actor.email ||
  (isGrantableRole(invite.role) &&
    rolesGivenBy(actor.role).includes(invite.role) &&
    (!invite.from || (isGrantableRole(invite.from) && canManage(actor.role, invite.from))));

const takeChange = (actor: Staff) => accountLimit([LIMITS.teamChangesPerAccount], actor._id, "That's a lot of team changes in a row.");

async function findInvite(id: string) {
  if (!OBJECT_ID.test(id)) return null;
  await requireDatabase();
  return StaffInviteModel.findById(id).lean();
}

// A new code for an invitation, replacing the last: only for whoever sent it, while they can still
// give its role. Answers { code, codeExpiresAt }.
export async function newInviteCode(actor: Staff, id: string) {
  const invite = await findInvite(id);
  if (!invite) return inviteGoneResponse();
  if (invite.invitedBy !== actor.email) {
    return errorResponse(
      403,
      `Only ${invite.invitedBy}, who sent this invitation, can see its codes. Call it off and invite them yourself instead.`,
      "not-yours",
    );
  }
  if (!isGrantableRole(invite.role) || !rolesGivenBy(actor.role).includes(invite.role)) {
    return errorResponse(
      403,
      `As ${ROLES[actor.role].label}, you can't give the ${ROLES[invite.role as GrantableRole]?.label ?? ""} role any more.`,
      "not-allowed",
    );
  }
  if (invite.tokenExpiresAt <= new Date())
    return errorResponse(409, "The invitation's link has stopped working. Email it again first.", "link-expired");
  const limited = await takeChange(actor);
  if (limited) return limited;
  const code = freshCode();
  const saved = await StaffInviteModel.updateOne({ _id: invite._id }, { $set: code.fields });
  if (saved.matchedCount === 0) return inviteGoneResponse();
  return Response.json({ code: code.code, codeExpiresAt: code.expiresAt.toISOString() });
}

// Emails the invitation again with a new link; the old link stops working. Answers { emailed }.
export async function resendInvite(actor: Staff, id: string) {
  const invite = await findInvite(id);
  if (!invite) return inviteGoneResponse();
  if (!canHandle(actor, invite)) return errorResponse(403, "Only someone who can give this role can email this invitation.", "not-allowed");
  const limited = await takeChange(actor);
  if (limited) return limited;
  const token = freshToken();
  const saved = await StaffInviteModel.findOneAndUpdate(
    { _id: invite._id },
    { $set: { ...token.fields, emailedAt: null } },
    { returnDocument: "after" },
  ).lean();
  if (!saved) return inviteGoneResponse();
  const emailed = await emailInvite(saved, token.token);
  return emailed
    ? Response.json({ emailed: true })
    : errorResponse(502, "The email couldn't be sent just now. Try again in a few minutes.", "email-failed");
}

// Calls off an invitation
export async function cancelInvite(actor: Staff, id: string) {
  const invite = await findInvite(id);
  if (!invite) return inviteGoneResponse();
  if (!canHandle(actor, invite)) return errorResponse(403, "Only someone who can give this role can call this invitation off.", "not-allowed");
  const limited = await takeChange(actor);
  if (limited) return limited;
  await StaffInviteModel.deleteOne({ _id: invite._id });
  return Response.json({ cancelled: true });
}

export type TeamInvite = {
  id: string;
  email: string;
  role: GrantableRole;
  from: GrantableRole | null;
  invitedBy: string;
  invitedByName: string | null;
  sentAt: string;
  emailed: boolean;
  linkExpiresAt: string;
  linkWorks: boolean;
  // Whether there's a code that still works (its value is never read back), and for whoever sent it,
  // when it stops working: the page shows a code it was given only while this still matches
  codeWorks: boolean;
  codeExpiresAt: string | null;
  hasAccount: boolean;
  // What the viewer can do with it: see codes (only whoever sent it), and email it again or call it off
  mine: boolean;
  canHandle: boolean;
};

// The invitations waiting, newest first, as the viewer may handle them
export async function readInvites(viewer: Staff): Promise<TeamInvite[]> {
  await requireDatabase();
  const invites = await StaffInviteModel.find().sort({ createdAt: -1 }).lean();
  const accounts = new Set(
    (await UserModel.find({ email: { $in: invites.map((invite) => invite.email) } }, { email: 1 }).lean()).map((user) => user.email),
  );
  const now = new Date();
  return invites.flatMap((invite): TeamInvite[] => {
    if (!isGrantableRole(invite.role)) return [];
    const mine = invite.invitedBy === viewer.email;
    const codeWorks = Boolean(invite.codeHash && invite.codeExpiresAt && invite.codeExpiresAt > now && (invite.codeTries ?? 0) < MAX_CODE_TRIES);
    return [
      {
        id: String(invite._id),
        email: invite.email,
        role: invite.role,
        from: isGrantableRole(invite.from) ? invite.from : null,
        invitedBy: invite.invitedBy,
        invitedByName: invite.invitedByName ?? null,
        sentAt: invite.createdAt.toISOString(),
        emailed: Boolean(invite.emailedAt),
        linkExpiresAt: invite.tokenExpiresAt.toISOString(),
        linkWorks: invite.tokenExpiresAt > now,
        codeWorks,
        codeExpiresAt: mine && codeWorks && invite.codeExpiresAt ? invite.codeExpiresAt.toISOString() : null,
        hasAccount: accounts.has(invite.email),
        mine,
        canHandle: canHandle(viewer, invite),
      },
    ];
  });
}

export type InviteView = {
  email: string;
  role: GrantableRole;
  from: GrantableRole | null;
  invitedBy: string;
  linkUntil: string;
};

// The invitation an emailed link leads to, for its page; null when there's none, or its link has
// stopped working
export async function inviteForToken(token: string): Promise<InviteView | null> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  await requireDatabase();
  const invite = await StaffInviteModel.findOne({ tokenHash: sha256(token) }).lean();
  if (!invite || invite.tokenExpiresAt <= new Date() || !isGrantableRole(invite.role)) return null;
  return {
    email: invite.email,
    role: invite.role,
    from: isGrantableRole(invite.from) ? invite.from : null,
    invitedBy: personText(invite.invitedByName, invite.invitedBy),
    linkUntil: dayText(invite.tokenExpiresAt),
  };
}

// Accepts an invitation for the signed-in customer: { token, code }. The role is given only when the
// link still works, it's for their address, the code matches and still works, and whoever sent it can
// still give the role. The code is used up in the same transaction that gives the role, so it works once.
export async function acceptInvite(user: { _id: unknown; email: string }, token: unknown, typed: unknown) {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) return errorResponse(404, "This invitation isn't valid.", "not-found");
  const code = tidyCode(typed);
  if (!code) return errorResponse(400, `Enter the ${CODE_LENGTH}-character code you were given.`, "no-code");
  await requireDatabase();
  const now = new Date();
  const invite = await StaffInviteModel.findOne({ tokenHash: sha256(token) }).lean();
  if (!invite || invite.tokenExpiresAt <= now || !isGrantableRole(invite.role)) {
    return errorResponse(404, "This invitation isn't valid any more. Ask whoever invited you to send a new one.", "not-found");
  }
  const inviter = personText(invite.invitedByName, invite.invitedBy);
  if (invite.email !== user.email) {
    return errorResponse(403, `This invitation is for ${invite.email}. Sign in with that address to accept it.`, "wrong-account");
  }
  const codeHash = invite.codeHash;
  if (!codeHash || !invite.codeExpiresAt || invite.codeExpiresAt <= now || (invite.codeTries ?? 0) >= MAX_CODE_TRIES) {
    return errorResponse(409, `This code doesn't work any more. Ask ${inviter} for a new one.`, "code-expired");
  }
  if (!CODE_SHAPE.test(code) || sha256(code) !== codeHash) {
    const counted = await StaffInviteModel.findOneAndUpdate(
      { _id: invite._id, codeHash },
      { $inc: { codeTries: 1 } },
      { returnDocument: "after" },
    ).lean();
    const tries = counted?.codeTries ?? MAX_CODE_TRIES;
    // Too many wrong tries: the code is done with, so it can't be guessed
    if (tries >= MAX_CODE_TRIES) {
      await StaffInviteModel.updateOne({ _id: invite._id, codeHash }, { $unset: { codeHash: "", codeExpiresAt: "" } });
      return errorResponse(400, `That code isn't right, and it can't be used any more. Ask ${inviter} for a new one.`, "code-locked");
    }
    const left = MAX_CODE_TRIES - tries;
    return Response.json(
      { error: `That code isn't right. ${left} ${left === 1 ? "try" : "tries"} left.`, reason: "wrong-code", triesLeft: left },
      { status: 400 },
    );
  }

  // Whoever sent it must still be able to give the role, and change the one it's from
  const role = invite.role;
  const from = isGrantableRole(invite.from) ? invite.from : null;
  const inviterRole = await staffRoleFor(invite.invitedBy);
  if (!inviterRole || !rolesGivenBy(inviterRole).includes(role) || (from && !canManage(inviterRole, from))) {
    await StaffInviteModel.deleteOne({ _id: invite._id });
    return errorResponse(409, `${inviter} can't give this role any more, so the invitation has been called off.`, "inviter-cant");
  }

  const outcome = await StaffMemberModel.db.transaction(async (session) => {
    const used = await StaffInviteModel.findOneAndDelete({ _id: invite._id, codeHash, codeExpiresAt: { $gt: now } }, { session }).lean();
    if (!used) return "used" as const;
    if (from) {
      const changed = await StaffMemberModel.updateOne(
        { email: invite.email, role: from },
        { $set: { role, changedBy: invite.invitedBy } },
        { session },
      );
      if (changed.modifiedCount === 0) return "changed" as const;
    } else {
      if (await StaffMemberModel.exists({ email: invite.email }).session(session)) return "changed" as const;
      await StaffMemberModel.create([{ email: invite.email, role, addedBy: invite.invitedBy, changedBy: invite.invitedBy }], { session });
    }
    await StaffChangeModel.create([{ at: new Date(), by: invite.invitedBy, byRole: invite.invitedByRole, email: invite.email, from, to: role }], {
      session,
    });
    return "done" as const;
  });
  if (outcome === "used") return errorResponse(409, `This code doesn't work any more. Ask ${inviter} for a new one.`, "code-expired");
  if (outcome === "changed") {
    return errorResponse(409, "Your place on the team changed since this was sent, so it no longer applies. Ask for a new invitation.", "changed");
  }
  return Response.json({ accepted: true, role, roleLabel: ROLES[role].label });
}
