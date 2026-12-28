import { withAccount } from "@/app/lib/account-api";
import { readJsonBody } from "@/app/lib/http";
import { isOrderNumber } from "@/app/lib/order-rules";
import { confirmOnlinePayment } from "@/app/lib/orders";
import { SUPPORT_EMAIL } from "@/app/lib/site";
import { accountLimit, LIMITS } from "@/app/lib/rate-limit";

// Razorpay's window paid for one of the customer's orders: { razorpayOrderId, paymentId, signature },
// as the window reported them. Checked against Razorpay's signature before the order is placed.
export async function POST(request: Request, ctx: RouteContext<"/api/orders/[number]/payment">) {
  const { number } = await ctx.params;
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  const { razorpayOrderId, paymentId, signature } = body;
  if (!isOrderNumber(number) || typeof razorpayOrderId !== "string" || typeof paymentId !== "string") {
    return Response.json({ error: "Send the order's razorpayOrderId, paymentId and signature" }, { status: 400 });
  }

  return withAccount(async (user) => {
    const limited = await accountLimit([LIMITS.paymentChecksPerAccount], user._id, "Too many payment checks just now.");
    if (limited) return limited;
    const result = await confirmOnlinePayment(user, number, { razorpayOrderId, paymentId, signature });
    if (result === "paid") return Response.json({ status: "paid", number });
    if (typeof result === "object") return Response.json({ error: result.refunded, reason: "refunded", number }, { status: 409 });
    if (result === "not-found") return Response.json({ error: "There's no order with that number", reason: "not-found" }, { status: 404 });
    return Response.json(
      {
        error: `We couldn't confirm this payment. If money has left your account, write to ${SUPPORT_EMAIL} with your order number, ${number}.`,
        reason: "not-confirmed",
      },
      { status: 400 },
    );
  });
}
