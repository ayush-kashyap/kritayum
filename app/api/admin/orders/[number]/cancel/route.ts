import { withAdmin } from "@/app/lib/admin";
import { cancelOrderByShop } from "@/app/lib/admin-orders";
import { readJsonBody } from "@/app/lib/http";
import { isOrderNumber, isOrderStep } from "@/app/lib/order-rules";

// The shop cancels an order before delivery: { from, reason? }. No charge; an order paid online gets
// its total due back. Answers 200, 404, or 409.
export async function POST(request: Request, ctx: RouteContext<"/api/admin/orders/[number]/cancel">) {
  const { number } = await ctx.params;
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  if (!isOrderNumber(number) || !isOrderStep(body.from) || (body.reason != null && typeof body.reason !== "string")) {
    return Response.json({ error: "Send the order's current status, and the reason as text" }, { status: 400 });
  }
  if (reason.length > 300) return Response.json({ error: "Keep the reason to 300 characters", fields: { reason: "Keep it to 300 characters" } }, { status: 400 });
  const { from } = body;
  return withAdmin("orders", async (staff) => {
    const result = await cancelOrderByShop(number, { from, reason }, staff);
    if (result.result === "done") return Response.json({ status: "cancelled" });
    return Response.json({ error: result.error, reason: result.reason }, { status: result.status });
  });
}
