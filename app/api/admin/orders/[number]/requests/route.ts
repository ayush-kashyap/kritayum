import { withAdmin } from "@/app/lib/admin";
import { refundRequest, updateRequest, type RequestItem } from "@/app/lib/admin-orders";
import { OBJECT_ID } from "@/app/lib/cart-lines";
import { readJsonBody } from "@/app/lib/http";
import { isOrderNumber, REQUEST_NOTE_MAX } from "@/app/lib/order-rules";

const ACTIONS = new Set(["approve", "decline", "complete", "refund"]);

// A return or replacement request on one item: { productId, size, design (null for a plain piece),
// action }. action "approve", "decline" or "complete" moves it on, with { note } for the customer and,
// completing a return, { refund } in rupees; "refund" pays a completed return's refund, { via:
// "razorpay" | "manual" }.
export async function POST(request: Request, ctx: RouteContext<"/api/admin/orders/[number]/requests">) {
  const { number } = await ctx.params;
  if (!isOrderNumber(number)) return Response.json({ error: "There's no order with that number." }, { status: 404 });
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  const { productId, size, design, action, note, refund, via } = body;
  if (
    typeof productId !== "string" ||
    !OBJECT_ID.test(productId) ||
    typeof size !== "string" ||
    !(design === null || (typeof design === "string" && OBJECT_ID.test(design))) ||
    typeof action !== "string" ||
    !ACTIONS.has(action)
  ) {
    return Response.json({ error: "Send the item's productId, size and design, and an action" }, { status: 400 });
  }
  if (note !== undefined && (typeof note !== "string" || note.length > REQUEST_NOTE_MAX)) {
    return Response.json({ error: `Keep the note to ${REQUEST_NOTE_MAX} characters.`, reason: "note" }, { status: 400 });
  }
  if (refund != null && (typeof refund !== "number" || !Number.isInteger(refund) || refund < 0)) {
    return Response.json({ error: "Enter the refund in whole rupees.", reason: "refund" }, { status: 400 });
  }
  const which: RequestItem = { productId, size, design: design as string | null };
  return withAdmin("orders", async (staff) => {
    const result =
      action === "refund"
        ? await refundRequest(number, which, via === "razorpay" ? "razorpay" : "manual", staff)
        : await updateRequest(
            number,
            which,
            {
              action: action as "approve" | "decline" | "complete",
              note: typeof note === "string" ? note : "",
              refund: typeof refund === "number" ? refund : null,
            },
            staff,
          );
    if (result.result === "done") return Response.json({ status: "done" });
    return Response.json({ error: result.error, reason: result.reason }, { status: result.status });
  });
}
