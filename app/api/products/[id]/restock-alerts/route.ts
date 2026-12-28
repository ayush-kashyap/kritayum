import { withAccount } from "@/app/lib/account-api";
import { isDatabaseUnavailable } from "@/app/lib/db";
import { readJsonBody, unavailableResponse } from "@/app/lib/http";
import { accountLimit, LIMITS } from "@/app/lib/rate-limit";
import { askForRestock, cancelRestock, waitingSizes } from "@/app/lib/restock";
import { getCurrentUser } from "@/app/lib/session";
import { releaseExpiredHolds } from "@/app/lib/stock-holds";

// "Notify me" on a product page: emails a signed-in customer once when a sold-out size is back.

// The sizes of this product the visitor is waiting for: { signedIn, sizes, stockChanged }. Guests wait
// for none. A product page with sold-out sizes asks as it opens, so holds that ran out give their
// pieces back here too; stockChanged says this product's page should be loaded again.
export async function GET(_request: Request, ctx: RouteContext<"/api/products/[id]/restock-alerts">) {
  const { id } = await ctx.params;
  try {
    const stockChanged = (await releaseExpiredHolds({ showStock: true })).includes(id);
    const user = await getCurrentUser();
    if (!user?.passwordSetAt) return Response.json({ signedIn: false, sizes: [], stockChanged });
    return Response.json({ signedIn: true, sizes: await waitingSizes(user._id, id), stockChanged });
  } catch (error) {
    if (isDatabaseUnavailable(error)) return unavailableResponse("Try again in a few minutes.");
    throw error;
  }
}

const readSize = (body: Record<string, unknown>) => (typeof body.size === "string" && body.size.trim() ? body.size.trim().slice(0, 30) : null);

// Waits for a sold-out size: { size }. Answers 201 { sizes }, or 404 / 409 when it can't be waited for.
export async function POST(request: Request, ctx: RouteContext<"/api/products/[id]/restock-alerts">) {
  const { id } = await ctx.params;
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  const size = readSize(body);
  if (!size) return Response.json({ error: "Choose a size" }, { status: 400 });
  return withAccount(async (user) => {
    const limited = await accountLimit([LIMITS.restockAlertsPerAccount], user._id, "You've changed your alerts a lot just now.");
    if (limited) return limited;
    const problem = await askForRestock(user._id, id, size);
    if (problem) return Response.json({ error: problem.error, reason: problem.reason }, { status: problem.status });
    return Response.json({ sizes: await waitingSizes(user._id, id) }, { status: 201 });
  });
}

// Stops waiting for a size: { size }. Answers 200 { sizes }.
export async function DELETE(request: Request, ctx: RouteContext<"/api/products/[id]/restock-alerts">) {
  const { id } = await ctx.params;
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  const size = readSize(body);
  if (!size) return Response.json({ error: "Choose a size" }, { status: 400 });
  return withAccount(async (user) => {
    const limited = await accountLimit([LIMITS.restockAlertsPerAccount], user._id, "You've changed your alerts a lot just now.");
    if (limited) return limited;
    await cancelRestock(user._id, id, size);
    return Response.json({ sizes: await waitingSizes(user._id, id) });
  });
}
