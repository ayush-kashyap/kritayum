import { withAccount } from "@/app/lib/account-api";
import { getCart } from "@/app/lib/cart";
import { OBJECT_ID } from "@/app/lib/cart-lines";
import { readJsonBody, tooManyRequests, waitText } from "@/app/lib/http";
import { CHECKOUT_KEY, isPaymentMethod } from "@/app/lib/order-rules";
import { placeOrder } from "@/app/lib/orders";
import { accountLimit, LIMITS, takeRateLimits } from "@/app/lib/rate-limit";
import { ORDERS_EMAIL } from "@/app/lib/site";

// Places the signed-in customer's order for everything in their cart that can be bought:
// { addressId, paymentMethod: "cod" | "online", expectedTotal, checkoutKey }. expectedTotal is the
// total the checkout page showed, in rupees; checkoutKey is made by the page, so sending the same
// request again answers with the same order. Cash on delivery answers 201 { status: "placed",
// number }. Paying online answers 201 { status: "pay", number, payment }, for Razorpay's window;
// the order is placed once the payment is confirmed (see ../orders/[number]/payment).
export async function POST(request: Request) {
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  const { addressId, paymentMethod, expectedTotal, checkoutKey } = body;
  if (typeof addressId !== "string" || !OBJECT_ID.test(addressId)) {
    return Response.json({ error: "Choose a delivery address", reason: "no-address" }, { status: 400 });
  }
  if (!isPaymentMethod(paymentMethod)) {
    return Response.json({ error: "Choose how you'd like to pay", reason: "no-payment-method" }, { status: 400 });
  }
  if (typeof expectedTotal !== "number" || !Number.isInteger(expectedTotal) || expectedTotal < 0) {
    return Response.json({ error: "Send the total the page showed, in rupees" }, { status: 400 });
  }
  if (typeof checkoutKey !== "string" || !CHECKOUT_KEY.test(checkoutKey)) {
    return Response.json({ error: "Send a checkoutKey: 16 to 64 letters, digits or hyphens" }, { status: 400 });
  }

  return withAccount(async (user) => {
    const tries = await accountLimit([LIMITS.checkoutsPerAccount], user._id, "Too many tries to check out just now.");
    if (tries) return tries;
    const orders = await takeRateLimits([[LIMITS.ordersPerAccountDaily, String(user._id)]]);
    if (!orders.allowed) {
      return tooManyRequests(
        orders.retryAfterSeconds,
        `You've placed a lot of orders today. For a bulk order, write to ${ORDERS_EMAIL}. Or try again in ${waitText(orders.retryAfterSeconds)}.`,
        "too-many-orders",
      );
    }
    const cart = await getCart();
    const placed = await placeOrder({ user, cart, addressId, paymentMethod, expectedTotal, checkoutKey }).catch(async (error: unknown) => {
      await orders.giveBack();
      throw error;
    });
    if (placed.result === "problem") {
      await orders.giveBack();
      return Response.json({ error: placed.error, reason: placed.reason }, { status: placed.status });
    }
    if (placed.result === "placed") return Response.json({ status: "placed", number: placed.number }, { status: 201 });
    return Response.json(
      {
        status: "pay",
        number: placed.number,
        payment: placed.payment,
        // Filled in for the customer in Razorpay's window
        prefill: {
          name: user.name,
          email: user.email,
          contact: user.addresses.find((saved) => String(saved._id) === addressId)?.phone ?? user.phone ?? "",
        },
      },
      { status: 201 },
    );
  });
}
