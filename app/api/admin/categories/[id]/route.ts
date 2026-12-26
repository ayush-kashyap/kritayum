import { withAdmin } from "@/app/lib/admin";
import { deleteCategory, moveCategory, readCategoryInput, updateCategory } from "@/app/lib/admin-categories";
import { readJsonBody } from "@/app/lib/http";

// Changes a category: { move: "up" | "down" } moves it among its siblings; otherwise the details
// sent change (name, slug, description, visible). Admins only.
export async function PATCH(request: Request, ctx: RouteContext<"/api/admin/categories/[id]">) {
  const { id } = await ctx.params;
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  if ("move" in body) {
    if (body.move !== "up" && body.move !== "down") return Response.json({ error: 'Move it "up" or "down"' }, { status: 400 });
    const direction = body.move;
    return withAdmin("menu", () => moveCategory(id, direction));
  }
  return withAdmin("menu", () => updateCategory(id, readCategoryInput(body)));
}

// Deletes a category with nothing under it. Admins only.
export async function DELETE(_request: Request, ctx: RouteContext<"/api/admin/categories/[id]">) {
  const { id } = await ctx.params;
  return withAdmin("menu", () => deleteCategory(id));
}
