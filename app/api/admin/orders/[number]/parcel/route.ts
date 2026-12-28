import { withAdmin } from "@/app/lib/admin";
import { receiveParcel } from "@/app/lib/admin-orders";
import { isOrderNumber } from "@/app/lib/order-rules";

// The parcel of an order cancelled on its way is back with the shop: its pieces go back to the stock
export async function POST(_request: Request, ctx: RouteContext<"/api/admin/orders/[number]/parcel">) {
  const { number } = await ctx.params;
  if (!isOrderNumber(number)) return Response.json({ error: "There's no order with that number." }, { status: 404 });
  return withAdmin("orders", async (staff) => {
    const result = await receiveParcel(number, staff);
    if (result.result === "done") return Response.json({ status: "done" });
    return Response.json({ error: result.error, reason: result.reason }, { status: result.status });
  });
}
