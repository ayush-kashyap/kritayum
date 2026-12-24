import { withAccount } from "@/app/lib/account-api";
import { readJsonBody, tooManyRequests, waitText } from "@/app/lib/http";
import { hashPassword, verifyPassword } from "@/app/lib/password";
import { passwordProblem } from "@/app/lib/password-rules";
import { LIMITS, takeRateLimits } from "@/app/lib/rate-limit";
import { endOtherSessions } from "@/app/lib/session";
import { UserModel } from "@/app/models/user";

const invalid = (fields: Record<string, string>, reason = "invalid-details") =>
  Response.json({ error: Object.values(fields)[0], reason, fields }, { status: 400 });

// Sets the signed-in customer's password: { password, currentPassword }. An account made before
// passwords sets its first one without currentPassword (the site sends it here until it has one);
// changing one takes the current password. Other devices are signed out; this one stays signed in.
export async function POST(request: Request) {
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  const password = typeof body.password === "string" ? body.password : "";
  const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";

  return withAccount(
    async (user) => {
      const problem = passwordProblem(password, user.email);
      if (problem) return invalid({ password: problem });

      const saved = await UserModel.findById(user._id, { passwordHash: 1 }).select("+passwordHash").lean();
      if (saved?.passwordHash) {
        if (!currentPassword) return invalid({ currentPassword: "Enter your current password" });
        const tries = await takeRateLimits([[LIMITS.currentPasswordTriesPerAccount, String(user._id)]]);
        if (!tries.allowed) {
          return tooManyRequests(tries.retryAfterSeconds, `Too many wrong passwords. Try again in ${waitText(tries.retryAfterSeconds)}.`, "too-many-tries");
        }
        if (!(await verifyPassword(currentPassword, saved.passwordHash))) {
          return invalid({ currentPassword: "That isn't your current password" }, "wrong-password");
        }
        await tries.giveBack();
        if (await verifyPassword(password, saved.passwordHash)) {
          return invalid({ password: "That's your current password. Choose a new one." });
        }
      }

      const passwordSetAt = new Date();
      await UserModel.updateOne({ _id: user._id }, { $set: { passwordHash: await hashPassword(password), passwordSetAt } });
      await endOtherSessions(user._id, { keepCurrent: true });
      return Response.json({ status: "saved", passwordSetAt: passwordSetAt.toISOString() });
    },
    { allowWithoutPassword: true },
  );
}
