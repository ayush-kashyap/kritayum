import type { Metadata } from "next";
import { Suspense } from "react";
import { History, MailPlus, ShieldCheck, UserPlus, Users } from "lucide-react";
import { Loading, PageHeading, Section, SectionSkeleton, Skeleton } from "@/app/(shop)/account/account-ui";
import { loadAdmin, type Staff } from "@/app/lib/admin";
import { readTeam, type TeamChange, type TeamPerson } from "@/app/lib/admin-team";
import { isDatabaseUnavailable } from "@/app/lib/db";
import { AREA_LABELS, canManage, roleText, ROLES, rolesGivenBy, STAFF_ROLES, type StaffRole } from "@/app/lib/staff-roles";
import { CODE_MINUTES, type TeamInvite } from "@/app/lib/team-invites";
import { AdminUnavailable, formatDate, formatDateTime } from "../admin-ui";
import { InviteItem } from "./invite-list";
import { AddMember, MemberActions } from "./team-forms";

export const metadata: Metadata = { title: "Team" };

// The heading shows at once; the team loads in behind it
export const instant = true;

function RoleBadge({ role }: { role: StaffRole }) {
  return (
    <span className="inline-flex rounded-full border border-primary/40 px-2.5 py-0.5 text-xs font-bold whitespace-nowrap text-brand">
      {ROLES[role].label}
    </span>
  );
}

// Who someone is: their account's name and their address, and whether they can open the panel yet
function PersonCell({ person, you }: { person: TeamPerson; you: boolean }) {
  return (
    <td className="max-w-80 px-4 py-3">
      <span className="block truncate font-bold">
        {person.name ?? person.email}
        {you && <span className="ml-2 text-xs font-normal text-muted-foreground">(you)</span>}
      </span>
      {person.name && <span className="block truncate text-muted-foreground">{person.email}</span>}
      {!person.ready && (
        <span className="block text-xs text-muted-foreground">
          {person.name ? "Hasn't set a password yet" : "Hasn't signed up yet"}: can&apos;t open the panel until then
        </span>
      )}
    </td>
  );
}

// One line of the history: who did what to whom
function changeText({ by, byRole, email, from, to }: TeamChange) {
  const who = `${by} (${roleText(byRole)})`;
  if (from && to) return `${who} changed ${email} from ${ROLES[from].label} to ${ROLES[to].label}`;
  if (to) return `${who} gave ${email} the ${ROLES[to].label} role`;
  return `${who} took ${email} off the team${from ? ` (was ${ROLES[from].label})` : ""}`;
}

// What an invitation is for, and who sent it when, as its row says them
function inviteTexts(invite: TeamInvite) {
  const role = ROLES[invite.role].label;
  return {
    roleText: invite.from ? `From ${ROLES[invite.from].label} to ${role}` : `To join as ${role}`,
    sentText: `Sent by ${invite.invitedByName ? `${invite.invitedByName} (${invite.invitedBy})` : invite.invitedBy} on ${formatDateTime(invite.sentAt)}${
      invite.hasAccount ? "" : " · no account yet"
    }`,
    linkText: invite.linkWorks ? `Link works until ${formatDate(invite.linkExpiresAt)}` : "Its link has stopped working",
  };
}

async function readTeamOrNull(viewer: Staff) {
  try {
    return await readTeam(viewer);
  } catch (error) {
    if (isDatabaseUnavailable(error)) return null;
    throw error;
  }
}

async function Team() {
  const admin = await loadAdmin("team", "/v1/admin/team");
  const team = admin && (await readTeamOrNull(admin));
  if (!admin || !team) return <AdminUnavailable />;
  const { superAdmins, members, invites, changes } = team;
  const givable = rolesGivenBy(admin.role);
  const invitedTo = new Map(invites.map((invite) => [invite.email, invite.role]));

  return (
    <div className="flex flex-col gap-6">
      {givable.length > 0 && (
        <Section
          icon={UserPlus}
          title="Add someone"
          headingId="add-member"
          description={`As ${ROLES[admin.role].label}, you can give ${givable.map((role) => ROLES[role].label).join(", ")}.`}
        >
          <AddMember roles={givable} />
        </Section>
      )}

      {(invites.length > 0 || givable.length > 0) && (
        <Section
          icon={MailPlus}
          title="Invitations"
          headingId="team-invites"
          description={`People join, or get a new role, once they open the emailed link and enter the code. Only whoever sent an invitation sees its codes; each works once, for ${CODE_MINUTES} minutes.`}
        >
          {invites.length === 0 ? (
            <p className="text-sm text-muted-foreground">No invitations waiting.</p>
          ) : (
            <ul className="divide-y rounded-xl border">
              {invites.map((invite) => (
                <InviteItem key={invite.id} invite={invite} codeMinutes={CODE_MINUTES} {...inviteTexts(invite)} />
              ))}
            </ul>
          )}
        </Section>
      )}

      <section aria-labelledby="team-list">
        <h2 id="team-list" className="flex items-center gap-2 text-xl font-bold text-brand">
          <Users className="size-5" aria-hidden="true" />
          The team
          <span className="text-base font-normal text-muted-foreground">{superAdmins.length + members.length}</span>
        </h2>
        {/* relative: so the hidden labels inside are clipped too, rather than widening the page on phones */}
        <div className="relative mt-4 overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full min-w-[52rem] text-left">
            <caption className="sr-only">Everyone who can open the admin panel, highest role first</caption>
            <thead className="border-b text-xs tracking-wider text-muted-foreground uppercase">
              <tr>
                <th scope="col" className="px-4 py-3 font-bold">
                  Person
                </th>
                <th scope="col" className="px-4 py-3 font-bold">
                  Role
                </th>
                <th scope="col" className="px-4 py-3 font-bold">
                  Added
                </th>
                <th scope="col" className="px-4 py-3 text-right font-bold">
                  <span className="sr-only">Change or remove</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y text-sm">
              {superAdmins.map((person) => (
                <tr key={person.email}>
                  <PersonCell person={person} you={person.email === admin.email} />
                  <td className="px-4 py-3">
                    <RoleBadge role="super-admin" />
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">Set on the server</td>
                  <td className="px-4 py-3 text-right text-muted-foreground">
                    <span aria-hidden="true">—</span>
                    <span className="sr-only">Can only be changed on the server</span>
                  </td>
                </tr>
              ))}
              {members.map((member) => (
                <tr key={member.id}>
                  <PersonCell person={member} you={member.email === admin.email} />
                  <td className="px-4 py-3">
                    <RoleBadge role={member.role} />
                    {invitedTo.has(member.email) && (
                      <span className="mt-1 block text-xs whitespace-nowrap text-muted-foreground">
                        Invited to {ROLES[invitedTo.get(member.email) as StaffRole].label}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span className="block whitespace-nowrap">{formatDate(member.addedAt)}</span>
                    <span className="block max-w-56 truncate text-muted-foreground">by {member.addedBy}</span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {canManage(admin.role, member.role) && member.email !== admin.email ? (
                      <MemberActions id={member.id} email={member.email} role={member.role} roles={givable} />
                    ) : (
                      <>
                        <span aria-hidden="true" className="text-muted-foreground">
                          —
                        </span>
                        <span className="sr-only">
                          {member.email === admin.email ? "You can't change your own role" : "Only someone ranked above this role can change it"}
                        </span>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {members.length === 0 && (
          <p className="mt-3 text-sm text-muted-foreground">Nobody else is on the team yet. Add someone above to share the work.</p>
        )}
      </section>

      <Section
        icon={ShieldCheck}
        title="What each role can do"
        headingId="roles"
        description="Each role gives and changes only the roles below it, for people below it. Super admins are set on the server only."
      >
        <dl className="divide-y rounded-xl border">
          {(["super-admin", ...STAFF_ROLES] as const).map((role) => (
            <div key={role} className="grid grid-cols-1 gap-1 px-4 py-3 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4">
              <dt className="font-bold">{ROLES[role].label}</dt>
              <dd className="text-sm">
                <span className="block">{ROLES[role].description}</span>
                <span className="mt-0.5 block text-muted-foreground">{ROLES[role].areas.map((area) => AREA_LABELS[area]).join(", ")}</span>
              </dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section icon={History} title="History" headingId="team-history" description="Every change to the team, newest first. It can't be edited.">
        {changes.length === 0 ? (
          <p className="text-sm text-muted-foreground">No changes yet.</p>
        ) : (
          <ol className="divide-y rounded-xl border text-sm">
            {changes.map((change) => (
              <li key={change.id} className="flex flex-col gap-0.5 px-4 py-3 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                <span className="min-w-0 break-words">{changeText(change)}</span>
                <time dateTime={change.at} className="shrink-0 text-muted-foreground">
                  {formatDateTime(change.at)}
                </time>
              </li>
            ))}
          </ol>
        )}
      </Section>
    </div>
  );
}

function TeamSkeleton() {
  return (
    <Loading label="Loading the team…">
      <div className="flex flex-col gap-6">
        <SectionSkeleton rows={2} />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    </Loading>
  );
}

export default function AdminTeamPage() {
  return (
    <>
      <PageHeading title="Team" description="Who can open the admin panel, and what each person can do there." />
      <div className="mt-8">
        <Suspense fallback={<TeamSkeleton />}>
          <Team />
        </Suspense>
      </div>
    </>
  );
}
