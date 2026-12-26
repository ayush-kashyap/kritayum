import { withAdmin } from "@/app/lib/admin";
import { couponNotFoundResponse, findCouponDocument, readCouponInput, saveCoupon } from "@/app/lib/admin-coupons";
import { OBJECT_ID } from "@/app/lib/cart-lines";
import { getCategoryTree } from "@/app/lib/categories";
import { requireDatabase } from "@/app/lib/db";
import { readJsonBody } from "@/app/lib/http";
import { CouponModel } from "@/app/models/coupon";

// Changes a coupon. Only the fields sent change, so { active: false } just pauses it. Orders already
// placed keep the coupon as it was. Admins only.
export async function PATCH(request: Request, ctx: RouteContext<"/api/admin/coupons/[id]">) {
  const { id } = await ctx.params;
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;

  return withAdmin("coupons", async () => {
    const coupon = await findCouponDocument(id);
    if (!coupon) return couponNotFoundResponse();
    return saveCoupon(coupon, await readCouponInput(body, await getCategoryTree()), 200);
  });
}

// Deletes a coupon for good. Orders that used it keep their copy; carts that have it applied show
// it can't be used. Admins only.
export async function DELETE(_request: Request, ctx: RouteContext<"/api/admin/coupons/[id]">) {
  const { id } = await ctx.params;
  return withAdmin("coupons", async () => {
    if (!OBJECT_ID.test(id)) return couponNotFoundResponse();
    await requireDatabase();
    const { deletedCount } = await CouponModel.deleteOne({ _id: id });
    if (deletedCount === 0) return couponNotFoundResponse();
    return Response.json({ deleted: true });
  });
}
