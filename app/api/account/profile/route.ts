import { withAccount } from "@/app/lib/account-api";
import { readJsonBody } from "@/app/lib/http";
import { toPublicUser } from "@/app/models/user";
import { accountLimit, LIMITS } from "@/app/lib/rate-limit";

const PROFILE_FIELDS = ["name", "phone", "gender", "dob"] as const;

// Updates the customer's own details. Only the fields sent are changed; an empty phone removes it.
export async function PATCH(request: Request) {
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;

  return withAccount(async (user) => {
    const limited = await accountLimit([LIMITS.accountEditsPerAccount], user._id, "You've changed your account a lot just now.");
    if (limited) return limited;
    for (const field of PROFILE_FIELDS) {
      if (!(field in body)) continue;
      const value = body[field];
      const isEmpty = value === null || (typeof value === "string" && value.trim() === "");
      user.set(field, field === "phone" && isEmpty ? undefined : value);
    }
    await user.save();
    return Response.json({ user: toPublicUser(user) });
  });
}
