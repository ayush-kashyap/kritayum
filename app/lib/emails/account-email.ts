import { escapeHtml, firstName, layout, MUTED, paragraph, type Rendered } from "./order-email";

// Emails about the customer's account itself, in the same look as the order emails

// "ay***@gmail.com": enough to recognise an address without showing all of it
export function maskEmail(email: string) {
  const at = email.lastIndexOf("@");
  if (at < 1) return "***";
  const local = email.slice(0, at);
  return `${local.slice(0, local.length > 2 ? 2 : 1)}***${email.slice(at)}`;
}

// When something happened, in India's time, like "26 Dec 2026, 3:40 pm"
const changeTime = (at: Date) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(at);

// To the account's old address, once its email has changed: the new one (partly hidden), and who to
// write to if the customer didn't make the change
export function renderEmailChangedEmail({
  name,
  newEmail,
  changedAt,
  supportEmail,
}: {
  name: string | null;
  newEmail: string;
  changedAt: Date;
  supportEmail: string;
}): Rendered {
  const subject = "Your Kritayum email address was changed";
  const greeting = `Hi ${firstName(name)},`;
  const intro = `The email address on your Kritayum account was changed to ${maskEmail(newEmail)} on ${changeTime(changedAt)}. You now sign in with that address, and other devices were signed out.`;
  const notYou = `If this wasn't you, write to ${supportEmail} straight away.`;
  const supportLink = `<a href="mailto:${escapeHtml(supportEmail)}" style="color:${MUTED};text-decoration:underline;">${escapeHtml(supportEmail)}</a>`;
  const body = [
    paragraph(escapeHtml(greeting)),
    paragraph(escapeHtml(intro)),
    paragraph(`If this wasn't you, write to ${supportLink} straight away.`),
  ].join("\n");
  const footer = "Sent to the address that was on your Kritayum account.";
  return {
    subject,
    html: layout({ title: subject, preview: intro, heading: "Email address changed", body, footer }),
    text: `${[greeting, intro, notYou].join("\n\n")}\n`,
  };
}
