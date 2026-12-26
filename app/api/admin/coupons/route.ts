import { withAdmin } from "@/app/lib/admin";
import { readCouponInput, saveCoupon } from "@/app/lib/admin-coupons";
import { getCategoryTree } from "@/app/lib/categories";
import { readJsonBody } from "@/app/lib/http";
import { CouponModel } from "@/app/models/coupon";

// Adds a coupon. Answers 201 { coupon }, or 400 with a message per field. Admins only.
export async function POST(request: Request) {
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;

  return withAdmin("coupons", async () => saveCoupon(new CouponModel(), await readCouponInput(body, await getCategoryTree()), 201));
}
