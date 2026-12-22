import { withAdmin } from "@/app/lib/admin";
import { readProductInput, saveProduct } from "@/app/lib/admin-products";
import { getCategoryTree } from "@/app/lib/categories";
import { readJsonBody } from "@/app/lib/http";
import { ProductModel } from "@/app/models/product";

// Adds a product. Admins only.
export async function POST(request: Request) {
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;

  return withAdmin(async () =>
    saveProduct(new ProductModel(), readProductInput(body, await getCategoryTree(), { creating: true }), 201),
  );
}
