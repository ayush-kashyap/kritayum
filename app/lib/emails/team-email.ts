// The emails about the admin panel's team: an invitation for someone without an account yet, and,
// for someone who has one, a note that they've been added to the team or given a new role. Each links
// to the invitation, where they sign in and enter the code the person who invited them gives them.
// Dressed like the other emails (order-email.ts). Plain functions with nothing server-only.

import { button, escapeHtml, firstName, layout, MUTED, paragraph, SMALL, type Rendered } from "./order-email";

export type TeamEmailKind =
  // No account with this address yet
  | "invite"
  // An account, not on the team yet
  | "added"
  // On the team already, given another role
  | "new-role";

export function renderTeamEmail({
  kind,
  name,
  email,
  roleLabel,
  roleDescription,
  invitedBy,
  codeLength,
  codeMinutes,
  acceptUrl,
  linkUntil,
  supportEmail,
}: {
  kind: TeamEmailKind;
  // Their name, when they have an account
  name: string | null;
  email: string;
  roleLabel: string;
  roleDescription: string;
  // Who invited them, like "Ayush (ayush@example.com)"
  invitedBy: string;
  codeLength: number;
  codeMinutes: number;
  acceptUrl: string;
  // When the link stops working, like "3 January 2027"
  linkUntil: string;
  supportEmail: string;
}): Rendered {
  const subject =
    kind === "new-role"
      ? `You've been given the ${roleLabel} role on the Kritayum team by ${invitedBy}`
      : `You've been added to the Kritayum team as ${roleLabel} by ${invitedBy}`;
  const heading = kind === "invite" ? "You're invited to the team" : kind === "added" ? "You've been added to the team" : "You have a new role";
  const greeting = kind === "invite" ? "Hi there," : `Hi ${firstName(name)},`;
  const intro =
    kind === "new-role"
      ? `${invitedBy} has given you the ${roleLabel} role on the Kritayum team. ${roleDescription}`
      : `${invitedBy} has added you to the Kritayum team as ${roleLabel}. ${roleDescription}`;
  const steps = [
    kind === "invite"
      ? `Open the invitation and create your Kritayum account with this address, ${email}.`
      : `Open the invitation and sign in with this address, ${email}.`,
    `Enter the ${codeLength}-character code ${invitedBy} gives you. Each code works once, for ${codeMinutes} minutes, so ask for it when you're ready.`,
  ];
  const note = `The invitation works until ${linkUntil}. Nothing changes without the code, so if you weren't expecting this, you can ignore it.`;

  const body = [
    paragraph(escapeHtml(greeting)),
    paragraph(escapeHtml(intro)),
    `<ol style="margin:0 0 16px;padding-left:20px;">${steps.map((step) => `<li style="margin:0 0 8px;">${paragraph(escapeHtml(step)).replace("margin:0 0 16px;", "margin:0;")}</li>`).join("")}</ol>`,
    button(kind === "new-role" ? "Accept the new role" : "Accept the invitation", acceptUrl),
    `<p style="margin:16px 0 0;${SMALL}">${escapeHtml(note)}</p>`,
  ].join("\n");
  const text = [
    greeting,
    intro,
    steps.map((step, index) => `${index + 1}. ${step}`).join("\n"),
    `${kind === "new-role" ? "Accept the new role" : "Accept the invitation"}: ${acceptUrl}`,
    note,
  ].join("\n\n");
  const footer = `Sent by the Kritayum shop to ${escapeHtml(email)}. Questions? Write to <a href="mailto:${escapeHtml(supportEmail)}" style="color:${MUTED};text-decoration:underline;">${escapeHtml(supportEmail)}</a>.`;
  return { subject, html: layout({ title: subject, preview: intro, heading, body, footer }), text: `${text}\n` };
}
