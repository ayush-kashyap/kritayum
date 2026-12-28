import { cookies } from "next/headers";
import { withAccount } from "@/app/lib/account-api";
import { hasOrderUnderway, orderUnderwayResponse } from "@/app/lib/account-deletion";
import { deleteAccountCart } from "@/app/lib/cart";
import { deleteCheckoutVisits } from "@/app/lib/checkout-visits";
import { deleteAccountDesigns } from "@/app/lib/designs";
import { codeProblemResponse, readJsonBody } from "@/app/lib/http";
import { checkLoginCode, consumeLoginCode } from "@/app/lib/login-code";
import { limitKeys } from "@/app/lib/rate-limit";
import { deleteAccountRestocks } from "@/app/lib/restock";
import { SESSION_COOKIE } from "@/app/lib/session-token";
import { SessionModel } from "@/app/models/session";
import { UserModel } from "@/app/models/user";

// Deletes the account for good, once the code emailed by /api/account/deletion-code is entered.
// Removes the customer's details, addresses, cart and custom-print designs (the images their orders
// print stay with the orders), and signs them out on every device. Refused while an order is on its
// way (409 order-underway).
export async function DELETE(request: Request) {
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;

  const code = typeof body.code === "string" ? body.code.trim() : "";
  if (!/^\d{6}$/.test(code)) return Response.json({ error: "Enter the 6-digit code" }, { status: 400 });

  return withAccount(async (user) => {
    if (await hasOrderUnderway(user._id)) return orderUnderwayResponse();
    const check = await checkLoginCode(user.email, code, await limitKeys(request));
    if (check.result !== "valid") return codeProblemResponse(check);
    if (!(await consumeLoginCode(user.email, check.codeHash))) return codeProblemResponse({ result: "expired" });

    // The account goes first: any session left behind no longer leads to anyone
    await UserModel.deleteOne({ _id: user._id });
    await SessionModel.deleteMany({ user: user._id });
    await deleteAccountCart(user._id);
    await deleteAccountRestocks(user._id);
    await deleteCheckoutVisits(user._id);
    await deleteAccountDesigns(user._id);
    (await cookies()).delete(SESSION_COOKIE);
    return Response.json({ status: "deleted" });
  });
}
