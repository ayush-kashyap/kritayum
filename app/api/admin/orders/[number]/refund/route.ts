import { withAdmin } from "@/app/lib/admin";
import { markRefunded } from "@/app/lib/admin-orders";
import { readJsonBody } from "@/app/lib/http";
import { isOrderNumber } from "@/app/lib/order-rules";

// Pays a cancelled order's refund: { via: "razorpay" } sends it through Razorpay (orders paid
// online); { via: "manual" }, or nothing, notes it as sent some other way. Answers 200, or 409 when
// none is due.
export async function POST(request: Request, ctx: RouteContext<"/api/admin/orders/[number]/refund">) {
  const { number } = await ctx.params;
  if (!isOrderNumber(number)) return Response.json({ error: "There's no order with that number." }, { status: 404 });
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  const via = body.via === "razorpay" ? "razorpay" : "manual";
  return withAdmin("orders", async (staff) => {
    const result = await markRefunded(number, via, staff);
    if (result.result === "done") return Response.json({ refund: "refunded" });
    return Response.json({ error: result.error, reason: result.reason }, { status: result.status });
  });
}
