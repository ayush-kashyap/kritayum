import { withAdmin } from "@/app/lib/admin";
import { searchProductChoices } from "@/app/lib/admin-coupons";
import { readProductInput, saveProduct } from "@/app/lib/admin-products";
import { getCategoryTree } from "@/app/lib/categories";
import { readJsonBody } from "@/app/lib/http";
import { ProductModel } from "@/app/models/product";

// Adds a product. Admins only.
export async function POST(request: Request) {
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;

  return withAdmin("products", async () =>
    saveProduct(new ProductModel(), readProductInput(body, await getCategoryTree(), { creating: true }), 201),
  );
}

// Finds products by name, slug or colour: ?q=words. Answers { products }, newest first, at most 12,
// hidden ones too. The coupon form picks products with it. Admins only.
export async function GET(request: Request) {
  const search = (new URL(request.url).searchParams.get("q") ?? "").slice(0, 100);
  return withAdmin(["products", "coupons"], async () => Response.json({ products: await searchProductChoices(search) }));
}
