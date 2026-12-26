import "server-only";
import type { ClientSession } from "mongoose";
import type { Staff } from "@/app/lib/admin";
import { fieldErrorsResponse } from "@/app/lib/admin";
import { isSuperAdminEmail, superAdminEmails } from "@/app/lib/admin-access";
import { OBJECT_ID } from "@/app/lib/cart-lines";
import { requireDatabase } from "@/app/lib/db";
import { normalizeEmail } from "@/app/lib/login-code";
import { accountLimit, LIMITS } from "@/app/lib/rate-limit";
import { canManage, isGrantableRole, MAX_STAFF, ROLES, rolesGivenBy, type GrantableRole, type StaffRole } from "@/app/lib/staff-roles";
import { createInvite, dropInvitesFor, readInvites } from "@/app/lib/team-invites";
import { StaffChangeModel } from "@/app/models/staff-change";
import { StaffInviteModel } from "@/app/models/staff-invite";
import { StaffMemberModel } from "@/app/models/staff-member";
import { UserModel } from "@/app/models/user";

// The team on the admin panel's Team page, and the changes to it. Every rule is checked here, on the
// server, whatever the page shows: someone gives only the roles ranked below their own, and changes or
// removes only people whose role is below their own (see lib/staff-roles.ts). Each change and its
// record in the history are saved together, or not at all. Giving a role, or a higher or different
// one, only sends an invitation, accepted with a code (lib/team-invites.ts); a lower role or removal
// applies at once, as taking access away shouldn't wait.

// Someone on the team. name is their account's, once they have one; ready once they've set a password,
// which the panel needs.
export type TeamPerson = { email: string; name: string | null; ready: boolean };
export type TeamMember = TeamPerson & { id: string; role: GrantableRole; addedBy: string; changedBy: string; addedAt: string; changedAt: string };
export type TeamChange = { id: string; at: string; by: string; byRole: string; email: string; from: GrantableRole | null; to: GrantableRole | null };

// How many changes the history shows
const HISTORY_LENGTH = 50;

const roleOrNull = (value: unknown) => (isGrantableRole(value) ? value : null);

// The super admins, the members highest role first, the invitations waiting (as the viewer may
// handle them) and the latest changes
export async function readTeam(viewer: Staff) {
  await requireDatabase();
  const [members, changes, invites] = await Promise.all([
    StaffMemberModel.find().lean(),
    StaffChangeModel.find().sort({ at: -1 }).limit(HISTORY_LENGTH).lean(),
    readInvites(viewer),
  ]);
  const supers = superAdminEmails();
  const users = await UserModel.find(
    { email: { $in: [...supers, ...members.map((member) => member.email)] } },
    { email: 1, name: 1, passwordSetAt: 1 },
  ).lean();
  const accounts = new Map(users.map((user) => [user.email, user]));
  const person = (email: string): TeamPerson => {
    const account = accounts.get(email);
    return { email, name: account?.name ?? null, ready: Boolean(account?.passwordSetAt) };
  };

  return {
    superAdmins: supers.map(person),
    members: members
      .flatMap((member): TeamMember[] =>
        isGrantableRole(member.role)
          ? [
              {
                ...person(member.email),
                id: String(member._id),
                role: member.role,
                addedBy: member.addedBy,
                changedBy: member.changedBy,
                addedAt: member.createdAt.toISOString(),
                changedAt: member.updatedAt.toISOString(),
              },
            ]
          : [],
      )
      .sort((a, b) => ROLES[b.role].rank - ROLES[a.role].rank || a.email.localeCompare(b.email)),
    invites,
    changes: changes.map((change): TeamChange => ({
      id: String(change._id),
      at: change.at.toISOString(),
      by: change.by,
      byRole: change.byRole,
      email: change.email,
      from: roleOrNull(change.from),
      to: roleOrNull(change.to),
    })),
  };
}

const errorResponse = (status: number, error: string, reason: string) => Response.json({ error, reason }, { status });

const memberGoneResponse = () => errorResponse(404, "This person isn't on the team any more.", "not-found");

const changedMeanwhileResponse = () => errorResponse(409, "Someone changed this person's role a moment ago. Check it, then try again.", "changed");

const notYoursResponse = (role: StaffRole) =>
  errorResponse(403, `As ${ROLES[role].label}, you can only change people whose role is below yours.`, "not-allowed");

// Counts the change against the person's limit, so a stolen session can't churn the team
const takeChange = (actor: Staff) => accountLimit([LIMITS.teamChangesPerAccount], actor._id, "That's a lot of team changes in a row.");

// What a change did, for the history: whose role went from what to what (null: none)
type Done = { email: string; from: GrantableRole | null; to: GrantableRole | null };

// Saves a change to the team and its record in the history in one transaction, so neither is kept
// without the other. change returns what it did, or null when it found nothing to change.
function saveWithRecord(actor: Staff, change: (session: ClientSession) => Promise<Done | null>) {
  return StaffMemberModel.db.transaction(async (session) => {
    const done = await change(session);
    // byRole: "super-admin:manager" for a super admin viewing the panel as Manager
    const byRole = actor.role === actor.realRole ? actor.role : `${actor.realRole}:${actor.role}`;
    if (done) await StaffChangeModel.create([{ at: new Date(), by: actor.email, byRole, ...done }], { session });
    return done;
  });
}

// Gives someone a role: { email, role }
export async function addStaffMember(actor: Staff, body: Record<string, unknown>) {
  const email = normalizeEmail(body.email);
  const role = body.role;
  const fields: Record<string, string> = {};
  if (!email) fields.email = "Enter a valid email address";
  else if (isSuperAdminEmail(email)) fields.email = "This address is a super admin already, set on the server";
  if (!isGrantableRole(role) || !rolesGivenBy(actor.role).includes(role)) fields.role = "Choose one of the roles you can give";
  if (!email || !isGrantableRole(role) || Object.keys(fields).length > 0) return fieldErrorsResponse(fields);

  const limited = await takeChange(actor);
  if (limited) return limited;
  await requireDatabase();
  const [members, invites] = await Promise.all([StaffMemberModel.countDocuments(), StaffInviteModel.countDocuments({ from: null })]);
  // Invitations to join hold a place until they're accepted or called off
  if (members + invites >= MAX_STAFF) {
    return errorResponse(409, `The team has the most people it can (${MAX_STAFF}). Remove someone who no longer needs access first.`, "team-full");
  }
  if (await StaffMemberModel.exists({ email })) {
    return Response.json(
      {
        error: "Check the highlighted details",
        reason: "already-on-team",
        fields: { email: "This address is on the team already. Change their role in the list instead." },
      },
      { status: 409 },
    );
  }
  // They join once they accept with the code
  const issued = await createInvite(actor, { email, role, from: null });
  if (issued instanceof Response) return issued;
  return Response.json({ invited: true, invite: issued }, { status: 201 });
}

// Reads the role the page showed for the person, which the change only goes ahead from
function readFrom(actor: Staff, id: string, body: Record<string, unknown>) {
  if (!OBJECT_ID.test(id)) return memberGoneResponse();
  if (!isGrantableRole(body.from)) return errorResponse(400, "Reload the page and try again.", "invalid-details");
  if (!canManage(actor.role, body.from)) return notYoursResponse(actor.role);
  return body.from;
}

// What to say when a change found nobody with the role the page showed: gone, or changed since
async function missedResponse(id: string) {
  return (await StaffMemberModel.exists({ _id: id })) ? changedMeanwhileResponse() : memberGoneResponse();
}

// Changes someone's role: { from, to }. Only goes ahead if they still have from, so two people
// changing the same person at once can't undo each other without knowing. A lower role applies at
// once ({ changed: true }); a higher or different one is an invitation they accept with a code
// ({ invited: true, invite }), and until then they keep the role they have.
export async function changeStaffRole(actor: Staff, id: string, body: Record<string, unknown>) {
  const from = readFrom(actor, id, body);
  if (from instanceof Response) return from;
  const to = body.to;
  if (!isGrantableRole(to) || !rolesGivenBy(actor.role).includes(to)) return fieldErrorsResponse({ role: "Choose one of the roles you can give" });
  if (to === from) return Response.json({ changed: false });

  const limited = await takeChange(actor);
  if (limited) return limited;
  await requireDatabase();
  if (ROLES[to].rank >= ROLES[from].rank) {
    // Never their own entry, whatever the roles say
    const member = await StaffMemberModel.findOne({ _id: id, role: from, email: { $ne: actor.email } }, { email: 1 }).lean();
    if (!member) return missedResponse(id);
    const issued = await createInvite(actor, { email: member.email, role: to, from });
    if (issued instanceof Response) return issued;
    return Response.json({ invited: true, invite: issued });
  }
  const done = await saveWithRecord(actor, async (session) => {
    // Never their own entry, whatever the roles say
    const updated = await StaffMemberModel.findOneAndUpdate(
      { _id: id, role: from, email: { $ne: actor.email } },
      { $set: { role: to, changedBy: actor.email } },
      { session, projection: { email: 1 } },
    ).lean();
    return updated && { email: updated.email, from, to };
  });
  if (!done) return missedResponse(id);
  // An invitation waiting was based on the role they had
  await dropInvitesFor(done.email);
  return Response.json({ changed: true });
}

// Takes someone off the team: { from }, the role the page showed. They lose the panel at once.
export async function removeStaffMember(actor: Staff, id: string, body: Record<string, unknown>) {
  const from = readFrom(actor, id, body);
  if (from instanceof Response) return from;

  const limited = await takeChange(actor);
  if (limited) return limited;
  await requireDatabase();
  const done = await saveWithRecord(actor, async (session) => {
    const removed = await StaffMemberModel.findOneAndDelete(
      { _id: id, role: from, email: { $ne: actor.email } },
      { session, projection: { email: 1 } },
    ).lean();
    return removed && { email: removed.email, from, to: null };
  });
  if (!done) return missedResponse(id);
  await dropInvitesFor(done.email);
  return Response.json({ removed: true });
}
