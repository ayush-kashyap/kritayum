import { withAdmin } from "@/app/lib/admin";
import { readJsonBody } from "@/app/lib/http";
import { sendBackInStock } from "@/app/lib/restock";

// { productId, size }: emails the customers waiting for that size, from the Insights page. For people
// whose role includes Insights.
export async function POST(request: Request) {
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  return withAdmin("insights", () => sendBackInStock(body.productId, body.size));
}
