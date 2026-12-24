import { withAccount } from "@/app/lib/account-api";
import { readJsonBody } from "@/app/lib/http";
import { readRequestInput, requestReturn } from "@/app/lib/order-requests";
import { isOrderNumber } from "@/app/lib/order-rules";
import { accountLimit, LIMITS } from "@/app/lib/rate-limit";

// Asks to return or replace an item of one of the customer's orders:
// { productId, size, kind: "return" | "replace", quantity, reason, details?, newSize? }.
// Answers 201 with the request, 400 with a message per field, 404 for an order or item they don't
// have, and 409 when the item can't be sent back or was already asked about.
export async function POST(request: Request, ctx: RouteContext<"/api/orders/[number]/requests">) {
  const { number } = await ctx.params;
  if (!isOrderNumber(number)) return Response.json({ error: "There's no order with that number.", reason: "not-found" }, { status: 404 });
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  const read = readRequestInput(body);
  if ("fields" in read) {
    return Response.json({ error: "Check the highlighted details.", reason: "invalid-details", fields: read.fields }, { status: 400 });
  }

  return withAccount(async (user) => {
    const limited = await accountLimit([LIMITS.orderChangesPerAccount], user._id, "You've made a lot of changes to your orders just now.");
    if (limited) return limited;
    const result = await requestReturn(user, number, read.input);
    if (result.result === "requested") return Response.json({ request: result.request }, { status: 201 });
    const { status, reason, error, fields } = result;
    return Response.json({ error, reason, ...(fields ? { fields } : {}) }, { status });
  });
}
