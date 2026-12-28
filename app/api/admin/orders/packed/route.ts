import { withAdmin } from "@/app/lib/admin";
import { markPacked } from "@/app/lib/admin-orders";
import { readJsonBody } from "@/app/lib/http";
import { isOrderNumber } from "@/app/lib/order-rules";
import { MAX_RECEIPTS } from "@/app/lib/receipts";

// Marks printed orders packed: { numbers }. Only those still placed move. Answers { packed }.
export async function POST(request: Request) {
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  const { numbers } = body;
  if (
    !Array.isArray(numbers) ||
    numbers.length === 0 ||
    numbers.length > MAX_RECEIPTS ||
    !numbers.every((number) => typeof number === "string" && isOrderNumber(number))
  ) {
    return Response.json({ error: `Send up to ${MAX_RECEIPTS} order numbers` }, { status: 400 });
  }
  return withAdmin("orders", async (staff) => Response.json({ packed: await markPacked([...new Set(numbers as string[])], staff) }));
}
