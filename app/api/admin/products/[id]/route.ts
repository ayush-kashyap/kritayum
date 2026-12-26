import { withAdmin } from "@/app/lib/admin";
import { findProductDocument, productNotFoundResponse, readProductInput, saveProduct } from "@/app/lib/admin-products";
import { OBJECT_ID } from "@/app/lib/cart-lines";
import { getCategoryTree } from "@/app/lib/categories";
import { requireDatabase } from "@/app/lib/db";
import { readJsonBody } from "@/app/lib/http";
import { showProductChangesNow } from "@/app/lib/products";
import { deleteProductRestocks } from "@/app/lib/restock";
import { ProductModel } from "@/app/models/product";

// Changes a product. Only the fields sent change, so { visible: false } just hides it. Admins only.
export async function PATCH(request: Request, ctx: RouteContext<"/api/admin/products/[id]">) {
  const { id } = await ctx.params;
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;

  return withAdmin("products", async () => {
    const product = await findProductDocument(id);
    if (!product) return productNotFoundResponse();
    return saveProduct(product, readProductInput(body, await getCategoryTree(), { creating: false }), 200);
  });
}

// Deletes a product for good. Carts that hold it show it as no longer available. Admins only.
export async function DELETE(_request: Request, ctx: RouteContext<"/api/admin/products/[id]">) {
  const { id } = await ctx.params;
  return withAdmin("products", async () => {
    if (!OBJECT_ID.test(id)) return productNotFoundResponse();
    await requireDatabase();
    const { deletedCount } = await ProductModel.deleteOne({ _id: id });
    if (deletedCount === 0) return productNotFoundResponse();
    await deleteProductRestocks(id);
    showProductChangesNow();
    return Response.json({ deleted: true });
  });
}
