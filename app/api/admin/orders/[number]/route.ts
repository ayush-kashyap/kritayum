import { fieldErrorsResponse, withAdmin } from "@/app/lib/admin";
import { setOrderStatus } from "@/app/lib/admin-orders";
import { readJsonBody } from "@/app/lib/http";
import { isOrderNumber, isOrderStep } from "@/app/lib/order-rules";
import { readShipmentInput } from "@/app/lib/shipment";

// Moves an order to another step: { from, to, shipment? }, from being the status the page showed.
// shipment ({ courier, trackingNumber, trackingUrl }) is saved with a move to shipped or later.
// Answers 200, 400 with fields when the shipment isn't right, 404, or 409 when the order changed
// in the meantime.
export async function PATCH(request: Request, ctx: RouteContext<"/api/admin/orders/[number]">) {
  const { number } = await ctx.params;
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  if (!isOrderNumber(number) || !isOrderStep(body.from) || !isOrderStep(body.to)) {
    return Response.json({ error: "Send the order's current status and the one to move it to" }, { status: 400 });
  }
  const { from, to } = body;
  const read = body.shipment == null ? null : readShipmentInput(body.shipment);
  if (read && "fields" in read) return fieldErrorsResponse(read.fields);
  return withAdmin("orders", async (staff) => {
    const result = await setOrderStatus(number, { from, to, shipment: read?.shipment }, staff);
    if (result.result === "done") return Response.json({ status: to });
    return Response.json({ error: result.error, reason: result.reason }, { status: result.status });
  });
}
