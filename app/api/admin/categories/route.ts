import { withAdmin } from "@/app/lib/admin";
import { addCategory, readCategoryInput } from "@/app/lib/admin-categories";
import { readJsonBody } from "@/app/lib/http";

// Adds a category to the shop's menu: under parentId, or as a top item when it's null. Admins only.
export async function POST(request: Request) {
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  const parentId = body.parentId === null || body.parentId === undefined ? null : body.parentId;
  if (parentId !== null && typeof parentId !== "string") {
    return Response.json({ error: "Give the parent category's id" }, { status: 400 });
  }
  return withAdmin("menu", () => addCategory(parentId, readCategoryInput(body)));
}
