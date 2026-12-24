import { addLine, changeLine, findLine, isQuantity, OBJECT_ID, overStock, removeLine, type CartLine } from "@/app/lib/cart-lines";
import { MAX_QUANTITY } from "@/app/lib/cart-rules";
import { cartProblemResponse, changeCart, currentStock, designsInCart, findBuyableProduct, withCart } from "@/app/lib/cart";
import { designPlacesProblem, designProblemResponse, findSameDesign, forgetDesign, isDesignProblem, readDesignInput, saveDesign } from "@/app/lib/designs";
import { readJsonBody, tooManyRequests, waitText } from "@/app/lib/http";
import { limitKeys, LIMITS, takeRateLimits } from "@/app/lib/rate-limit";
import { getCurrentUser } from "@/app/lib/session";

// The visitor's cart, item by item. An item is a product in one size, named by productId and size,
// and for a custom print, by its design's id too. Works signed in or not: a signed-in customer's
// cart is kept with their account, a guest's in their browser; only signed-in customers can add
// their own designs. Prices are never sent: the cart page reads them from the shop.

const isSize = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= 30;

// The item a request is about, or the answer to send when it doesn't name one properly
function itemOf(body: Record<string, unknown>) {
  const { productId, size, design } = body;
  if (typeof productId !== "string" || !OBJECT_ID.test(productId) || !isSize(size)) {
    return Response.json({ error: "Say which item: its productId and size" }, { status: 400 });
  }
  if (design != null && (typeof design !== "string" || !OBJECT_ID.test(design))) {
    return Response.json({ error: "Say which item: its design's id" }, { status: 400 });
  }
  return { productId, size, design: (design as string | null | undefined) ?? null };
}

const badQuantity = () =>
  Response.json({ error: `Choose a quantity from 1 to ${MAX_QUANTITY}` }, { status: 400 });

const notForSale = () =>
  Response.json(
    { error: "This item isn't available in that size any more.", reason: "unavailable" },
    { status: 404 },
  );

const saved = (status = 200) => Response.json({ status: "saved" }, { status });

// Counts a cart change against the limit for the visitor's device. Returns the answer to send
// when it's used up, or null to go ahead.
async function cartLimit(request: Request) {
  const { device, network } = await limitKeys(request);
  const limit = await takeRateLimits([
    [LIMITS.cartChangesPerDevice, device],
    [LIMITS.cartChangesPerIp, network],
  ]);
  if (limit.allowed) return null;
  return tooManyRequests(limit.retryAfterSeconds, `Your cart changed a lot just now. Try again in ${waitText(limit.retryAfterSeconds)}.`);
}

// Adds an item: { productId, size, quantity?, design? }. Adding one that's already there adds to its
// quantity. design, for a product that can be customised: { prints: [{ area, key, name }], note? },
// the images uploaded through /api/designs/uploads. Each design is an item of its own; adding the
// same images with the same note again adds to that item.
export async function POST(request: Request) {
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  const { productId, size } = body;
  const item = itemOf({ productId, size });
  if (item instanceof Response) return item;
  const quantity = body.quantity ?? 1;
  if (!isQuantity(quantity)) return badQuantity();
  const design = body.design == null ? null : readDesignInput(body.design);
  if (isDesignProblem(design)) return designProblemResponse(design);

  return withCart(async () => {
    const limited = await cartLimit(request);
    if (limited) return limited;
    const product = await findBuyableProduct(item.productId, item.size);
    if (!product) return notForSale();
    // Not more than are left of the size, counting what's in the cart already
    const add = (lines: CartLine[], line: CartLine) => overStock(lines, item, quantity, product.left) ?? addLine(lines, line);
    if (product.left !== null && product.left <= 0) {
      return Response.json({ error: `Size ${item.size} is sold out.`, reason: "sold-out" }, { status: 409 });
    }
    if (!design) {
      if (product.customisation?.required) {
        return Response.json({ error: "Add your design first: this product is only sold printed.", reason: "design-required" }, { status: 409 });
      }
      const problem = await changeCart((lines) => add(lines, { productId: item.productId, size: item.size, quantity }));
      return problem ? cartProblemResponse(problem) : saved(201);
    }

    const user = await getCurrentUser();
    if (!user) return Response.json({ error: "Sign in to add your own design.", reason: "signed-out" }, { status: 401 });
    const same = await findSameDesign(user._id, await designsInCart(user._id, item.productId, item.size), design);
    if (same) {
      const placesProblem = designPlacesProblem(product.customisation, design);
      if (placesProblem) return designProblemResponse(placesProblem);
      const problem = await changeCart((lines) => add(lines, { productId: item.productId, size: item.size, quantity, design: same }));
      return problem ? cartProblemResponse(problem) : Response.json({ status: "saved", design: same }, { status: 201 });
    }
    const designed = await saveDesign(user._id, item.productId, product.customisation, design);
    if (isDesignProblem(designed)) return designProblemResponse(designed);
    const problem = await changeCart((lines) => add(lines, { productId: item.productId, size: item.size, quantity, design: designed.id }));
    if (problem) {
      await forgetDesign(designed.id);
      return cartProblemResponse(problem);
    }
    return Response.json({ status: "saved", design: designed.id }, { status: 201 });
  });
}

// Changes an item: { productId, size, design?, quantity?, newSize? }
export async function PATCH(request: Request) {
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  const item = itemOf(body);
  if (item instanceof Response) return item;
  const { quantity, newSize } = body;
  if (quantity !== undefined && !isQuantity(quantity)) return badQuantity();
  if (newSize !== undefined && !isSize(newSize)) return Response.json({ error: "Choose a size" }, { status: 400 });

  return withCart(async () => {
    const limited = await cartLimit(request);
    if (limited) return limited;
    // The new size must be one the product still comes in
    const moving = newSize !== undefined && newSize !== item.size;
    if (moving && !(await findBuyableProduct(item.productId, newSize))) return notForSale();
    const target = moving ? newSize : item.size;
    const left = (await currentStock(item.productId))?.[target] ?? null;
    const problem = await changeCart((lines) => {
      const current = findLine(lines, item);
      // Fewer pieces are always fine, even of a size with fewer left than that
      if (current && (moving || (quantity ?? current.quantity) > current.quantity)) {
        const short = overStock(lines, { productId: item.productId, size: target }, quantity ?? current.quantity, left, current);
        if (short) return short;
      }
      return changeLine(lines, item, { quantity, newSize });
    });
    return problem ? cartProblemResponse(problem) : saved();
  });
}

// Removes an item: { productId, size, design? }
export async function DELETE(request: Request) {
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  const item = itemOf(body);
  if (item instanceof Response) return item;

  return withCart(async () => {
    const limited = await cartLimit(request);
    if (limited) return limited;
    await changeCart((lines) => removeLine(lines, item));
    return saved();
  });
}
