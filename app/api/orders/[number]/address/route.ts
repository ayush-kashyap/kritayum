import { withAccount } from "@/app/lib/account-api";
import { readJsonBody } from "@/app/lib/http";
import { changeOrderAddress, readAddressInput } from "@/app/lib/order-changes";
import { isOrderNumber } from "@/app/lib/order-rules";
import { accountLimit, LIMITS } from "@/app/lib/rate-limit";

// Changes where one of the customer's orders is delivered, until it's packed:
// { fullName, phone, line1, line2?, landmark? }. The PIN code, city and state stay the order's.
// Answers 200 { address }, 400 with a message per field, 404, or 409 once it's packed.
export async function PATCH(request: Request, ctx: RouteContext<"/api/orders/[number]/address">) {
  const { number } = await ctx.params;
  if (!isOrderNumber(number)) return Response.json({ error: "There's no order with that number.", reason: "not-found" }, { status: 404 });
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  const read = readAddressInput(body);
  if ("fields" in read) {
    return Response.json({ error: "Check the highlighted details.", reason: "invalid-details", fields: read.fields }, { status: 400 });
  }

  return withAccount(async (user) => {
    const limited = await accountLimit([LIMITS.orderChangesPerAccount], user._id, "You've made a lot of changes to your orders just now.");
    if (limited) return limited;
    const result = await changeOrderAddress(user, number, read.input);
    if (result.result === "done") return Response.json({ address: result.value });
    const { status, reason, error, fields } = result;
    return Response.json({ error, reason, ...(fields ? { fields } : {}) }, { status });
  });
}
