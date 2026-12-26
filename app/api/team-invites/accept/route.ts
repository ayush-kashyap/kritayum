import { headers } from "next/headers";
import { withAccount } from "@/app/lib/account-api";
import { readJsonBody, tooManyRequests, waitText } from "@/app/lib/http";
import { limitKeys, LIMITS, takeRateLimits } from "@/app/lib/rate-limit";
import { acceptInvite } from "@/app/lib/team-invites";

// Accepts an invitation to the team from its page: { token, code }, the token from the emailed link
// and the code the person who invited them gave them. Answers { accepted, role, roleLabel }; see
// lib/team-invites.ts for when it refuses.
export async function POST(request: Request) {
  // It gives a role, so only this site's own page may ask (browsers set Sec-Fetch-Site themselves)
  const site = (await headers()).get("sec-fetch-site");
  if (site !== null && site !== "same-origin" && site !== "none") {
    return Response.json({ error: "Accept the invitation from its page.", reason: "cross-site" }, { status: 403 });
  }
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  return withAccount(async (user) => {
    const { device } = await limitKeys(request);
    const tries = await takeRateLimits([
      [LIMITS.teamInviteTriesPerAccount, String(user._id)],
      [LIMITS.teamInviteTriesPerDevice, device],
    ]);
    if (!tries.allowed) {
      return tooManyRequests(
        tries.retryAfterSeconds,
        `Codes were entered too many times. Try again in ${waitText(tries.retryAfterSeconds)}.`,
        "too-many-tries",
      );
    }
    return acceptInvite(user, body.token, body.code);
  });
}
