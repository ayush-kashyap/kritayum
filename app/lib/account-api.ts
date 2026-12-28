import "server-only";
import { headers } from "next/headers";
import { Error as MongooseError } from "mongoose";
import { isDatabaseUnavailable } from "@/app/lib/db";
import { crossSiteResponse, fromAnotherSite, tooManyRequests, unavailableResponse, waitText } from "@/app/lib/http";
import { verifyPassword } from "@/app/lib/password";
import { PASSWORD_MAX } from "@/app/lib/password-rules";
import { LIMITS, takeRateLimits } from "@/app/lib/rate-limit";
import { getCurrentUser } from "@/app/lib/session";
import { UserModel } from "@/app/models/user";

export type AccountUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

// Runs an account change for the signed-in customer and turns failures into answers the forms
// can show: 401 when signed out, 403 for requests from another website and until the account has a
// password (accounts made before passwords must set one first), 400 with a message per field, 503
// while the database is down
export async function withAccount(
  run: (user: AccountUser) => Promise<Response>,
  { allowWithoutPassword = false }: { allowWithoutPassword?: boolean } = {},
): Promise<Response> {
  if (fromAnotherSite(await headers())) return crossSiteResponse();
  try {
    const user = await getCurrentUser();
    if (!user) {
      return Response.json({ error: "You've been signed out. Sign in again to continue.", reason: "signed-out" }, { status: 401 });
    }
    if (!user.passwordSetAt && !allowWithoutPassword) return passwordRequired();
    return await run(user);
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      return unavailableResponse("We can't reach your account right now. Try again in a few minutes.");
    }
    if (error instanceof MongooseError.ValidationError) return validationErrorResponse(error);
    console.error("Account request failed:", error);
    return Response.json({ error: "Something went wrong. Try again in a moment." }, { status: 500 });
  }
}

// The answer to a signed-in customer whose account has no password yet
export function passwordRequired() {
  return Response.json({ error: "Create a password to keep using your account.", reason: "password-required" }, { status: 403 });
}

// Checks the customer's current password before a change that could take the account from them,
// like a new email address. null when it's right; otherwise the answer to send: 400 for the
// currentPassword field, or 429 once 5 wrong tries in 15 minutes are used up (the same tries as
// changing the password). An account without a password must create one first.
export async function currentPasswordProblem(user: AccountUser, currentPassword: string): Promise<Response | null> {
  const saved = await UserModel.findById(user._id, { passwordHash: 1 }).select("+passwordHash").lean();
  if (!saved?.passwordHash) return passwordRequired();
  const refuse = (error: string, reason: string) => Response.json({ error, reason, fields: { currentPassword: error } }, { status: 400 });
  if (!currentPassword) return refuse("Enter your current password", "invalid-details");
  const tries = await takeRateLimits([[LIMITS.currentPasswordTriesPerAccount, String(user._id)]]);
  if (!tries.allowed) {
    return tooManyRequests(tries.retryAfterSeconds, `Too many wrong passwords. Try again in ${waitText(tries.retryAfterSeconds)}.`, "too-many-tries");
  }
  if (currentPassword.length > PASSWORD_MAX || !(await verifyPassword(currentPassword, saved.passwordHash))) {
    return refuse("That isn't your current password", "wrong-password");
  }
  await tries.giveBack();
  return null;
}

export function validationErrorResponse(error: MongooseError.ValidationError) {
  // Address problems come as "addresses.2.pincode": the form only needs "pincode"
  const fields: Record<string, string> = {};
  for (const [path, fieldError] of Object.entries(error.errors)) {
    fields[path.split(".").at(-1) ?? path] = fieldError.message;
  }
  // The address limit belongs to the whole list rather than one field
  const message = fields.addresses ?? "Check the highlighted details";
  return Response.json({ error: message, reason: "invalid-details", fields }, { status: 400 });
}
