import "server-only";
import { revalidateTag } from "next/cache";
import type { Types } from "mongoose";
import { requireDatabase } from "@/app/lib/db";
import { productTag } from "@/app/lib/products";
import { OrderModel } from "@/app/models/order";
import { ProductModel } from "@/app/models/product";

// Taking pieces from the shop's stock when an order is placed, and giving them back when it's
// cancelled. Only products whose stock is counted (trackStock) are touched. Each size's count is
// changed in one atomic update, so two orders for the last piece can't both get it.

export type StockPiece = { productId: string; size: string; quantity: number };

// The same product and size counted once, with their pieces together
function together(pieces: StockPiece[]) {
  const sums = new Map<string, StockPiece>();
  for (const piece of pieces) {
    const key = `${piece.productId}:${piece.size}`;
    const sum = sums.get(key);
    sums.set(key, sum ? { ...sum, quantity: sum.quantity + piece.quantity } : { ...piece });
  }
  return [...sums.values()];
}

// Shows products' new stock on their pages at once. Only from a Route Handler or Server Function:
// elsewhere their pages catch up within a minute (see getProductPage).
export function showStockNow(productIds: string[]) {
  for (const id of new Set(productIds)) revalidateTag(productTag(id), { expire: 0 });
}

// Gives pieces back to their sizes' stock. A size no longer in the product's stock is left alone.
export async function giveBackStock(pieces: StockPiece[]) {
  if (pieces.length === 0) return;
  await requireDatabase();
  for (const piece of together(pieces)) {
    await ProductModel.updateOne({ _id: piece.productId, "stock.size": piece.size }, { $inc: { "stock.$.quantity": piece.quantity } });
  }
}

export type TakeResult = { taken: StockPiece[] } | { short: StockPiece & { left: number } };

// Takes pieces from the stock of the products that count it: all of them, or, when one size has too
// few left, none, with the first size short. force takes them however few are left, which can go
// below 0: for an order already paid for online, which is better sent or refunded by the shop than lost.
export async function takeStock(pieces: StockPiece[], { force = false }: { force?: boolean } = {}): Promise<TakeResult> {
  const wanted = together(pieces).filter((piece) => piece.quantity > 0);
  if (wanted.length === 0) return { taken: [] };
  await requireDatabase();
  const counted = new Set(
    (await ProductModel.find({ _id: { $in: wanted.map((piece) => piece.productId) }, trackStock: true }, { _id: 1 }).lean()).map((row) => String(row._id)),
  );
  const taken: StockPiece[] = [];
  for (const piece of wanted) {
    if (!counted.has(piece.productId)) continue;
    const enough = force ? { "stock.size": piece.size } : { stock: { $elemMatch: { size: piece.size, quantity: { $gte: piece.quantity } } } };
    let result = await ProductModel.updateOne({ _id: piece.productId, trackStock: true, ...enough }, { $inc: { "stock.$.quantity": -piece.quantity } });
    // A counted product with no count for this size yet has none left
    if (result.modifiedCount === 0 && force) {
      result = await ProductModel.updateOne(
        { _id: piece.productId, trackStock: true, "stock.size": { $ne: piece.size } },
        { $push: { stock: { size: piece.size, quantity: -piece.quantity } } },
      );
    }
    if (result.modifiedCount === 1) {
      taken.push(piece);
      continue;
    }
    if (force) continue;
    // Counting may have been turned off since: then there's nothing to take
    const now = await ProductModel.findById(piece.productId, { trackStock: 1, stock: 1 }).lean();
    if (!now?.trackStock) continue;
    await giveBackStock(taken);
    return { short: { ...piece, left: Math.max(0, now.stock?.find((entry) => entry.size === piece.size)?.quantity ?? 0) } };
  }
  return { taken };
}

// What an order's stock record looks like
export const stockRecord = (pieces: StockPiece[]) =>
  pieces.length > 0 ? pieces.map(({ productId, size, quantity }) => ({ product: productId, size, quantity })) : undefined;

// Whether an order cancelled from this status was already with the courier: then its pieces go back
// to the stock only once the parcel is back with the shop
export const parcelWasOut = (status: string) => status === "shipped" || status === "out-for-delivery";

// Gives back what a cancelled order took, once however often it's called. Returns the products
// whose stock changed.
export async function giveBackOrderStock(orderId: Types.ObjectId) {
  await requireDatabase();
  const before = await OrderModel.findOneAndUpdate(
    { _id: orderId, "stockTaken.0": { $exists: true } },
    { $unset: { stockTaken: "" } },
    { returnDocument: "before", projection: { stockTaken: 1 } },
  ).lean();
  const pieces = (before?.stockTaken ?? []).map((piece) => ({ productId: String(piece.product), size: piece.size, quantity: piece.quantity }));
  await giveBackStock(pieces);
  return pieces.map((piece) => piece.productId);
}
