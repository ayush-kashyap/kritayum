import { withAccount } from "@/app/lib/account-api";
import { readJsonBody } from "@/app/lib/http";
import { cancelOrder, readCancelInput } from "@/app/lib/order-changes";
import { isOrderNumber } from "@/app/lib/order-rules";
import { accountLimit, LIMITS } from "@/app/lib/rate-limit";

// Cancels one of the customer's orders: { expectedCharge, reason? }. expectedCharge is the charge the
// page showed (0 when free). Answers 200 { charge, refund }, 404, or 409 when it can't be cancelled,
// the charge changed, or the shop moved the order on at the same moment.
export async function POST(request: Request, ctx: RouteContext<"/api/orders/[number]/cancel">) {
  const { number } = await ctx.params;
  if (!isOrderNumber(number)) return Response.json({ error: "There's no order with that number.", reason: "not-found" }, { status: 404 });
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  const input = readCancelInput(body);
  if (!input) return Response.json({ error: "Send the expected charge, and a reason from the list if any" }, { status: 400 });

  return withAccount(async (user) => {
    const limited = await accountLimit([LIMITS.orderChangesPerAccount], user._id, "You've made a lot of changes to your orders just now.");
    if (limited) return limited;
    const result = await cancelOrder(user, number, input);
    if (result.result === "done") return Response.json(result.value);
    const { status, reason, error } = result;
    return Response.json({ error, reason }, { status });
  });
}
