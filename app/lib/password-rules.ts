// What a password must be, checked in the browser as it's typed and again on the server. No rules
// about symbols or capitals: length is what makes a password hard to guess, so any 8 characters or
// more will do, as long as it isn't one of the passwords everyone tries first.

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

// The passwords tried first by anyone guessing, and the obvious ones for this shop
const COMMON = new Set([
  "password", "password1", "password12", "password123", "passw0rd", "p@ssw0rd", "p@ssword",
  "12345678", "123456789", "1234567890", "12341234", "11111111", "00000000", "87654321", "123123123",
  "qwertyui", "qwerty123", "qwertyuiop", "asdfghjk", "1q2w3e4r", "1qaz2wsx", "zaq12wsx", "abcd1234",
  "iloveyou", "welcome1", "welcome123", "letmein1", "sunshine", "princess", "football", "baseball",
  "superman", "starwars", "whatever", "trustno1", "monkey123", "dragon123", "india123", "india@123",
  "bharat123", "kritayum", "kritayum1", "kritayum123", "kritayum@123", "admin123", "changeme",
]);

// What's wrong with a password, or null when it can be used. email keeps people from using their
// own address, which anyone trying their account already knows.
export function passwordProblem(password: string, email?: string | null): string | null {
  if (password.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters`;
  if (password.length > PASSWORD_MAX) return `Use ${PASSWORD_MAX} characters or fewer`;
  if (!password.trim()) return "Use letters, numbers or symbols, not only spaces";
  const plain = password.toLowerCase();
  if (COMMON.has(plain)) return "That password is too easy to guess. Choose another.";
  if (/^(.)\1+$/.test(password)) return "Don't repeat one character. Choose another password.";
  if (email) {
    const address = email.trim().toLowerCase();
    const name = address.split("@")[0];
    if (plain === address || (name.length >= 4 && plain === name)) return "Don't use your email address as your password";
  }
  return null;
}
