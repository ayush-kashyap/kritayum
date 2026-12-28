import type { Metadata } from "next";
import Link from "next/link";
import AuthShell from "@/app/components/auth-shell";
import { primaryButtonClass } from "@/app/components/forms/styles";
import { isDatabaseUnavailable } from "@/app/lib/db";
import { loginPathFor } from "@/app/lib/return-path";
import { getCurrentUser } from "@/app/lib/session";
import { ROLES } from "@/app/lib/staff-roles";
import { CODE_LENGTH, CODE_MINUTES, inviteForToken, type InviteView } from "@/app/lib/team-invites";
import AcceptInviteForm, { SwitchAccount } from "./accept-invite-form";

export const metadata: Metadata = {
  title: "Team invitation | Kritayum",
  robots: { index: false },
  // The address holds the invitation's token: only this site's own pages are told it, as where the
  // visitor came from (so creating a password comes back here)
  referrer: "same-origin",
};

// The page checks the invitation and the session before it renders
export const instant = false;

const HOME = { href: "/", label: "Back to shop" };

// Who invited them, to what, and the address it's for
function Invitation({ invite }: { invite: InviteView }) {
  const role = ROLES[invite.role];
  return (
    <div className="text-center">
      <h1 className="text-2xl font-bold text-balance sm:text-3xl">{invite.from ? `Your new role: ${role.label}` : "Join the Kritayum team"}</h1>
      <p className="mt-2 text-balance text-foreground/70">
        {invite.from
          ? `You've been given the ${role.label} role by ${invite.invitedBy}. You're ${ROLES[invite.from].label} until you accept it.`
          : `You've been added to the team as ${role.label} by ${invite.invitedBy}.`}
      </p>
      <p className="mt-3 text-sm text-balance text-foreground/70">{role.description}</p>
      <p className="mt-3 font-bold wrap-break-word">{invite.email}</p>
    </div>
  );
}

// Where the link in an invitation to the team leads (lib/team-invites.ts). Whoever opens it signs in
// with the invited address, then enters the code the person who invited them gives them.
export default async function TeamInvitePage({ params }: PageProps<"/team-invite/[token]">) {
  const { token } = await params;
  let invite: InviteView | null;
  let user: Awaited<ReturnType<typeof getCurrentUser>>;
  try {
    [invite, user] = await Promise.all([inviteForToken(token), getCurrentUser()]);
  } catch (error) {
    if (!isDatabaseUnavailable(error)) throw error;
    return (
      <AuthShell back={HOME}>
        <p role="alert" className="text-center text-foreground/80">
          We can&apos;t open the invitation right now. Try again in a few minutes.
        </p>
      </AuthShell>
    );
  }

  if (!invite) {
    return (
      <AuthShell back={HOME}>
        <div className="text-center text-foreground">
          <h1 className="text-2xl font-bold text-balance sm:text-3xl">This invitation isn&apos;t valid</h1>
          <p className="mt-2 text-balance text-foreground/70">
            It has been accepted, called off or emailed again with a new link, or its link has stopped working. Ask whoever invited you to send a new
            one.
          </p>
        </div>
      </AuthShell>
    );
  }

  const loginPath = loginPathFor(`/team-invite/${token}`);
  if (!user) {
    return (
      <AuthShell back={HOME}>
        <Invitation invite={invite} />
        <p className="mt-6 text-center text-sm text-balance text-foreground/70">
          Sign in with this address to accept. No account yet? Create one with it on the next page.
        </p>
        <Link href={loginPath} className={`${primaryButtonClass} mt-6 w-full`}>
          Sign in or create an account
        </Link>
      </AuthShell>
    );
  }

  if (user.email !== invite.email) {
    return (
      <AuthShell back={HOME}>
        <Invitation invite={invite} />
        <p role="alert" className="mt-6 text-center text-sm text-balance text-destructive">
          You&apos;re signed in as {user.email}. Sign out, then sign in with {invite.email} to accept.
        </p>
        <SwitchAccount loginPath={loginPath} />
      </AuthShell>
    );
  }

  if (!user.passwordSetAt) {
    return (
      <AuthShell back={HOME}>
        <Invitation invite={invite} />
        <p className="mt-6 text-center text-sm text-balance text-foreground/70">
          The admin panel needs a password. Create one, and you&apos;ll come back here to accept.
        </p>
        {/* A full page load, so the password page knows to come back here */}
        <a href="/set-password" className={`${primaryButtonClass} mt-6 w-full`}>
          Create your password
        </a>
      </AuthShell>
    );
  }

  return (
    <AuthShell back={HOME}>
      <Invitation invite={invite} />
      <AcceptInviteForm token={token} codeLength={CODE_LENGTH} codeMinutes={CODE_MINUTES} invitedBy={invite.invitedBy} />
    </AuthShell>
  );
}
