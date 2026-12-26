import { withAccount } from "@/app/lib/account-api";
import { getCart } from "@/app/lib/cart";
import { recordCheckoutVisit } from "@/app/lib/checkout-visits";
import { accountLimit, LIMITS } from "@/app/lib/rate-limit";

// The checkout page saying it was opened, for the admin panel's Insights: who reached the last step.
// Notes the signed-in customer's cart as the shop prices it, not as the page says. Answers 204.
export async function POST() {
  return withAccount(async (user) => {
    const limited = await accountLimit([LIMITS.checkoutVisitsPerAccount], user._id, "Too many checkout visits just now.");
    if (limited) return limited;
    const cart = await getCart();
    if (cart.items.length > 0) await recordCheckoutVisit(user._id, { pieces: cart.count, total: cart.total });
    return new Response(null, { status: 204 });
  });
}
