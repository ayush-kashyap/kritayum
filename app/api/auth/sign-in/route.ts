import { moveGuestCartToAccount } from "@/app/lib/cart";
import { isDatabaseUnavailable, requireDatabase } from "@/app/lib/db";
import { crossSiteResponse, fromAnotherSite, readJsonBody, tooManyRequests, unavailableResponse, waitText } from "@/app/lib/http";
import { normalizeEmail } from "@/app/lib/login-code";
import { verifyPassword } from "@/app/lib/password";
import { PASSWORD_MAX } from "@/app/lib/password-rules";
import { limitKeys, LIMITS, takeRateLimits } from "@/app/lib/rate-limit";
import { createSession } from "@/app/lib/session";
import { UserModel, toPublicUser } from "@/app/models/user";

// Signs in with email and password: { email, password }. A wrong email, a wrong password and an
// account that has no password yet all get the same answer, in the same time, so this never says
// whether an address has an account. Limited per device, and per email address for wrong passwords.
export async function POST(request: Request) {
  if (fromAnotherSite(request.headers)) return crossSiteResponse();
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;

  const email = normalizeEmail(body.email);
  const password = typeof body.password === "string" ? body.password : "";
  if (!email || !password || password.length > PASSWORD_MAX) {
    return Response.json({ error: "Enter your email address and password", reason: "invalid-details" }, { status: 400 });
  }

  try {
    const { device, network } = await limitKeys(request);
    const tries = await takeRateLimits([
      [LIMITS.passwordTriesPerDevice, device],
      [LIMITS.wrongPasswordsPerEmail, email],
      [LIMITS.passwordTriesPerIp, network],
    ]);
    if (!tries.allowed) {
      const wait = waitText(tries.retryAfterSeconds);
      return tooManyRequests(tries.retryAfterSeconds, `Too many sign-in attempts. Try again in ${wait}, or reset your password.`, "too-many-tries");
    }

    await requireDatabase();
    const user = await UserModel.findOne({ email }).select("+passwordHash");
    // Checked even when there's no account (against a dummy hash), so both take as long
    const matches = await verifyPassword(password, user?.passwordHash);
    if (!user || !matches) {
      return Response.json({ error: "That email and password don't match.", reason: "wrong-password" }, { status: 401 });
    }
    // A right password isn't a wrong try
    await tries.giveBack();

    await createSession(user._id);
    // What they put in the cart before signing in joins the cart saved with their account
    await moveGuestCartToAccount(user._id).catch((error: unknown) => {
      console.error("Couldn't move the guest cart into the account:", error);
    });
    return Response.json({ status: "signed-in", user: toPublicUser(user) });
  } catch (error) {
    if (isDatabaseUnavailable(error)) return unavailableResponse("We can't sign you in right now. Try again in a few minutes.");
    console.error("Signing in with a password failed:", error);
    return Response.json({ error: "Something went wrong. Try again." }, { status: 500 });
  }
}
