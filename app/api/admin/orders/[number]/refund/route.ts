import { withAdmin } from "@/app/lib/admin";
import { markRefunded } from "@/app/lib/admin-orders";
import { isOrderNumber } from "@/app/lib/order-rules";

// Notes that a cancelled order's refund was paid. Answers 200, or 409 when none is due.
export async function POST(_request: Request, ctx: RouteContext<"/api/admin/orders/[number]/refund">) {
  const { number } = await ctx.params;
  if (!isOrderNumber(number)) return Response.json({ error: "There's no order with that number." }, { status: 404 });
  return withAdmin("orders", async () => {
    const result = await markRefunded(number);
    if (result.result === "done") return Response.json({ refund: "refunded" });
    return Response.json({ error: result.error, reason: result.reason }, { status: result.status });
  });
}
