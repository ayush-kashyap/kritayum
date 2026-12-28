import { fieldErrorsResponse, withAdmin } from "@/app/lib/admin";
import { saveShipment } from "@/app/lib/admin-orders";
import { readJsonBody } from "@/app/lib/http";
import { isOrderNumber } from "@/app/lib/order-rules";
import { readShipmentInput } from "@/app/lib/shipment";

// Saves an order's courier details: { courier, trackingNumber, trackingUrl, notify }. notify emails
// them to the customer when the order is on its way. Answers 200, 400 with fields, 404, or 409 when
// the order was cancelled.
export async function PATCH(request: Request, ctx: RouteContext<"/api/admin/orders/[number]/shipment">) {
  const { number } = await ctx.params;
  if (!isOrderNumber(number)) return Response.json({ error: "There's no order with that number." }, { status: 404 });
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  const read = readShipmentInput(body);
  if ("fields" in read) return fieldErrorsResponse(read.fields);
  return withAdmin("orders", async (staff) => {
    const result = await saveShipment(number, { shipment: read.shipment, notify: body.notify === true }, staff);
    if (result.result === "done") return Response.json({ shipment: read.shipment });
    return Response.json({ error: result.error, reason: result.reason }, { status: result.status });
  });
}
