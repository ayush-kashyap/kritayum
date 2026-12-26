import "server-only";

// The code email. renderLoginCodeEmail fills in {{OTP}}, {{EXPIRY}}, {{USER_NAME}}, {{YEAR}}, and the
// {{HEADING}}, {{INTRO}} and {{MESSAGE}} wording for what the code is for.
// The logo is a PNG because Gmail and Outlook don't show SVG images.
// Always light: it has no dark mode, and tells mail apps not to darken it. Apple Mail listens;
// Gmail's apps darken emails anyway.
const HTML_TEMPLATE = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <!-- Light only: tells mail apps not to darken it -->
  <meta name="color-scheme" content="light only">
  <meta name="supported-color-schemes" content="light only">
  <title>Kritayum | Email Verification</title>

  <style>
    :root { color-scheme: light only; supported-color-schemes: light only; }
  </style>
</head>

<body style="margin:0;padding:0;background-color:#f8f2e8;
font-family:Georgia,'Iowan Old Style',serif;color:#282321;">

<table width="100%" cellpadding="0" cellspacing="0" border="0"
  style="background-color:#f8f2e8;padding:40px 16px;">

  <tr>
    <td align="center">

      <table width="100%" cellpadding="0" cellspacing="0" border="0"
        style="max-width:500px;background-color:#f0e6d9;
        border:1px solid #d9c3aa;border-radius:12px;">

        <!-- Brand -->
        <tr>
          <td align="center" style="padding:36px 24px 24px;">

            <img
              src="https://res.cloudinary.com/dsubn3ekx/image/upload/w_400/v1797310667/logo_tzwha7.png"
              alt="Kritayum"
              width="200"
              style="display:block;width:200px;height:auto;
              border:0;outline:none;text-decoration:none;"
            />

          </td>
        </tr>

        <!-- Main heading -->
        <tr>
          <td align="center" style="padding:20px 32px 28px;">

            <h1
              style="font-family:Georgia,'Iowan Old Style',serif;
              font-size:30px;font-weight:400;line-height:1.3;
              color:#282321;margin:0 0 14px;">
              {{HEADING}}
            </h1>

            <p
              style="font-size:14px;line-height:24px;
              color:#8a7869;margin:0;">
              {{INTRO}}
            </p>

          </td>
        </tr>

        <!-- OTP box -->
        <tr>
          <td style="padding:0 32px;">

            <table width="100%" cellpadding="0" cellspacing="0"
              style="background-color:#d9c3aa;border-radius:8px;">

              <tr>
                <td align="center" style="padding:28px 16px;">

                  <p style="font-family:Arial,sans-serif;
                    font-size:10px;letter-spacing:2px;
                    font-weight:600;color:#5b4035;
                    margin:0 0 16px;">
                    YOUR ONE-TIME PASSWORD
                  </p>

                  <h2
                    style="font-family:Georgia,serif;
                    font-size:36px;letter-spacing:8px;
                    font-weight:400;color:#282321;
                    margin:0;">
                    {{OTP}}
                  </h2>

                  <p style="font-family:Arial,sans-serif;
                    font-size:12px;color:#5b4035;
                    margin:16px 0 0;">
                    Expires in {{EXPIRY}} minutes
                  </p>

                </td>
              </tr>
            </table>

          </td>
        </tr>

        <!-- Message -->
        <tr>
          <td style="padding:30px 32px 12px;">

            <p
              style="font-size:15px;color:#282321;margin:0 0 12px;">
              Hello {{USER_NAME}},
            </p>

            <p
              style="font-size:14px;line-height:24px;
              color:#8a7869;margin:0;">
              {{MESSAGE}}
            </p>

          </td>
        </tr>

        <!-- Security -->
        <tr>
          <td style="padding:20px 32px 30px;">

            <table width="100%" cellpadding="0" cellspacing="0">
              <tr>
                <td width="28" valign="top">
                  <span style="font-size:19px;color:#5b4035;">
                    &#10003;
                  </span>
                </td>

                <td>
                  <p
                    style="font-size:13px;font-weight:bold;
                    color:#282321;margin:0 0 6px;">
                    A note on security
                  </p>

                  <p
                    style="font-size:12px;line-height:20px;
                    color:#8a7869;margin:0;">
                    Your OTP is private. Never share it with anyone,
                    including someone claiming to represent Kritayum.
                  </p>
                </td>
              </tr>
            </table>

          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td align="center"
            style="padding:24px 20px;
            border-top:1px solid #d9c3aa;">

            <p
              style="font-family:Arial,sans-serif;
              font-size:11px;line-height:20px;
              color:#8a7869;margin:0;">
              If you didn't request this code, safely ignore this email.
              <br><br>
              &copy; {{YEAR}} Kritayum. All rights reserved.
              <br>
              Automated message. Please do not reply.
            </p>

          </td>
        </tr>

      </table>

    </td>
  </tr>
</table>

</body>
</html>
`;

// The plain-text copy sent alongside the HTML, for mail apps that don't show HTML.
// Spam filters also trust emails more when both are included.
const TEXT_TEMPLATE = `{{HEADING}}

Your Kritayum one-time password is {{OTP}}. It expires in {{EXPIRY}} minutes.

Hello {{USER_NAME}},

{{MESSAGE}}

A note on security: your OTP is private. Never share it with anyone, including someone claiming to represent Kritayum.

If you didn't request this code, safely ignore this email.

© {{YEAR}} Kritayum. Automated message. Please do not reply.
`;

const HTML_ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

// Names are typed by customers, so they're escaped before going into the HTML
function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, (character) => HTML_ESCAPES[character]);
}

function fill(template: string, values: Record<string, string>) {
  return template.replace(/\{\{(\w+)\}\}/g, (placeholder, key: string) => values[key] ?? placeholder);
}

// What the code is for. Each purpose has its own subject and wording, so a code to delete an
// account never looks like a sign-in code. The sign-in wording is the original template's.
// From the sign-in page, the purpose follows the account: none yet ("sign-up"), one made before
// passwords ("set-password") or one with a password ("reset-password", or "sign-in" when the code
// was asked for to sign in with). The email goes only to the
// address's owner, so saying which doesn't tell anyone else whether the address has an account.
export type CodePurpose = "sign-in" | "sign-up" | "set-password" | "reset-password" | "change-email" | "delete-account";

const PURPOSES: Record<CodePurpose, { subject: string; heading: string; intro: string; message: string }> = {
  "sign-in": {
    subject: "is your Kritayum sign-in code",
    heading: "A moment to verify.",
    intro: "Please use the verification code below to securely access your account.",
    message: "We received a request to sign in to your Kritayum account with this code. If it wasn't you, ignore this email: nobody can sign in without it.",
  },
  "sign-up": {
    subject: "is your code to create your Kritayum account",
    heading: "Welcome to Kritayum.",
    intro: "Use the code below to confirm your email and create your account.",
    message: "We received a request to create a Kritayum account with this email address. Enter this code to continue.",
  },
  "set-password": {
    subject: "is your code to set your Kritayum password",
    heading: "Set your password.",
    intro: "Use the code below to choose a password for your Kritayum account.",
    message: "Kritayum now uses passwords to sign in. Enter this code, then choose the password you'll sign in with from now on.",
  },
  "reset-password": {
    subject: "is your code to reset your Kritayum password",
    heading: "Reset your password.",
    intro: "Use the code below to choose a new password for your Kritayum account.",
    message:
      "We received a request to reset the password on your Kritayum account. If it wasn't you, ignore this email: your password stays as it is.",
  },
  "change-email": {
    subject: "is your code to confirm your new Kritayum email",
    heading: "Confirm your new email.",
    intro: "Use the code below to make this the email address for your Kritayum account.",
    message:
      "We received a request to change the email address on a Kritayum account to this one. Enter this code to confirm the change.",
  },
  "delete-account": {
    subject: "is your code to delete your Kritayum account",
    heading: "Confirm account deletion.",
    intro: "Use the code below to permanently delete your Kritayum account.",
    message:
      "We received a request to delete your Kritayum account. Entering this code deletes your details and saved addresses for good.",
  },
};

export function renderLoginCodeEmail({ code, validForMinutes, name, purpose = "sign-in" }: {
  code: string;
  validForMinutes: number;
  // The customer's name when they already have an account. New customers are greeted "Hello there".
  name?: string | null;
  purpose?: CodePurpose;
}) {
  const firstName = name?.trim().split(/\s+/)[0] || "there";
  const { subject, ...wording } = PURPOSES[purpose];
  const values = {
    OTP: code,
    EXPIRY: String(validForMinutes),
    YEAR: String(new Date().getFullYear()),
    HEADING: wording.heading,
    INTRO: wording.intro,
    MESSAGE: wording.message,
  };
  return {
    // The code in the subject lets customers read it straight from the notification
    subject: `${code} ${subject}`,
    html: fill(HTML_TEMPLATE, { ...values, USER_NAME: escapeHtml(firstName) }),
    text: fill(TEXT_TEMPLATE, { ...values, USER_NAME: firstName }),
  };
}
