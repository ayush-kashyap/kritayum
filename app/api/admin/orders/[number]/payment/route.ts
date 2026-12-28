import { withAdmin } from "@/app/lib/admin";
import { checkUnpaidOrder } from "@/app/lib/admin-orders";
import { isOrderNumber } from "@/app/lib/order-rules";

// Asks Razorpay whether an order still waiting for payment was paid, and records it if so. Answers
// { status: "paid" | "unpaid" }.
export async function POST(_request: Request, ctx: RouteContext<"/api/admin/orders/[number]/payment">) {
  const { number } = await ctx.params;
  if (!isOrderNumber(number)) return Response.json({ error: "There's no order with that number." }, { status: 404 });
  return withAdmin("orders", async (staff) => {
    const result = await checkUnpaidOrder(number, staff);
    if (result.result === "problem") return Response.json({ error: result.error, reason: result.reason }, { status: result.status });
    return Response.json({ status: result.result === "unpaid" ? "unpaid" : "paid" });
  });
}
