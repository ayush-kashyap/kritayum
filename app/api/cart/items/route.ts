import { addLine, changeLine, isQuantity, OBJECT_ID, removeLine } from "@/app/lib/cart-lines";
import { MAX_QUANTITY } from "@/app/lib/cart-rules";
import { cartProblemResponse, changeCart, findBuyableProduct, withCart } from "@/app/lib/cart";
import { readJsonBody } from "@/app/lib/http";

// The visitor's cart, item by item. An item is a product in one size, named by productId and size.
// Works signed in or not: a signed-in customer's cart is kept with their account, a guest's in
// their browser. Prices are never sent: the cart page reads them from the shop.

const isSize = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= 30;

// The item a request is about, or the answer to send when it doesn't name one properly
function itemOf(body: Record<string, unknown>) {
  const { productId, size } = body;
  if (typeof productId !== "string" || !OBJECT_ID.test(productId) || !isSize(size)) {
    return Response.json({ error: "Say which item: its productId and size" }, { status: 400 });
  }
  return { productId, size };
}

const badQuantity = () =>
  Response.json({ error: `Choose a quantity from 1 to ${MAX_QUANTITY}` }, { status: 400 });

const notForSale = () =>
  Response.json(
    { error: "This item isn't available in that size any more.", reason: "unavailable" },
    { status: 404 },
  );

const saved = (status = 200) => Response.json({ status: "saved" }, { status });

// Adds an item: { productId, size, quantity? }. Adding one that's already there adds to its quantity.
export async function POST(request: Request) {
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  const item = itemOf(body);
  if (item instanceof Response) return item;
  const quantity = body.quantity ?? 1;
  if (!isQuantity(quantity)) return badQuantity();

  return withCart(async () => {
    if (!(await findBuyableProduct(item.productId, item.size))) return notForSale();
    const problem = await changeCart((lines) => addLine(lines, { ...item, quantity }));
    return problem ? cartProblemResponse(problem) : saved(201);
  });
}

// Changes an item: { productId, size, quantity?, newSize? }
export async function PATCH(request: Request) {
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  const item = itemOf(body);
  if (item instanceof Response) return item;
  const { quantity, newSize } = body;
  if (quantity !== undefined && !isQuantity(quantity)) return badQuantity();
  if (newSize !== undefined && !isSize(newSize)) return Response.json({ error: "Choose a size" }, { status: 400 });

  return withCart(async () => {
    // The new size must be one the product still comes in
    if (newSize !== undefined && newSize !== item.size && !(await findBuyableProduct(item.productId, newSize))) {
      return notForSale();
    }
    const problem = await changeCart((lines) => changeLine(lines, item, { quantity, newSize }));
    return problem ? cartProblemResponse(problem) : saved();
  });
}

// Removes an item: { productId, size }
export async function DELETE(request: Request) {
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  const item = itemOf(body);
  if (item instanceof Response) return item;

  return withCart(async () => {
    await changeCart((lines) => removeLine(lines, item));
    return saved();
  });
}
