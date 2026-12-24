import "server-only";
import { randomBytes, scrypt as scryptCallback, timingSafeEqual, type ScryptOptions } from "node:crypto";

// Passwords are kept only as scrypt hashes, each with its own random salt, stored as
// "scrypt$N$r$p$salt$hash" so the cost can be raised later without breaking older hashes.

const COST = { N: 16384, r: 8, p: 1 };
const KEY_LENGTH = 64;

function scrypt(password: string, salt: Buffer, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, KEY_LENGTH, { ...options, maxmem: 64 * 1024 * 1024 }, (error, key) => (error ? reject(error) : resolve(key)));
  });
}

// The same characters typed on different devices can arrive as different code points: compare them as one
const normalise = (password: string) => password.normalize("NFC");

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await scrypt(normalise(password), salt, COST);
  return `scrypt$${COST.N}$${COST.r}$${COST.p}$${salt.toString("base64")}$${key.toString("base64")}`;
}

// A hash of nothing in particular, checked when there's no account or no password, so a wrong
// email takes as long to answer as a wrong password and the timing doesn't say which it was
let dummy: Promise<string> | undefined;

// Whether password matches stored, the hash saved with the account (null when it has none)
export async function verifyPassword(password: string, stored: string | null | undefined) {
  dummy ??= hashPassword(randomBytes(16).toString("hex"));
  const [scheme, n, r, p, salt, hash] = (stored ?? (await dummy)).split("$");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64");
  const key = await scrypt(normalise(password), Buffer.from(salt, "base64"), { N: Number(n), r: Number(r), p: Number(p) });
  return Boolean(stored) && key.length === expected.length && timingSafeEqual(key, expected);
}
