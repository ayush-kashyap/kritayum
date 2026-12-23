// Stock: how many pieces of each size are left, for products the shop chooses to count in the admin
// panel. Products that aren't counted can always be bought. Shared with the browser, so it holds
// nothing private.

// At or below this many left, customers are told how many
export const LOW_STOCK = 5;
// The most one size can be set to, so a slip of the keyboard isn't saved
export const MAX_STOCK = 99999;

// Pieces left of each size, by size; null when the product's stock isn't counted. Below 0 when more
// were sold than were left, as can happen when two people pay online for the last piece at once.
export type SizeStock = Record<string, number>;

type SavedStock = { trackStock?: boolean | null; stock?: { size?: string | null; quantity?: number | null }[] | null };

// A product's stock for each of its sizes, a size with no count being 0; null when it isn't counted
export function readStock(row: SavedStock, sizes: string[]): SizeStock | null {
  if (!row.trackStock) return null;
  return Object.fromEntries(sizes.map((size) => [size, row.stock?.find((entry) => entry.size === size)?.quantity ?? 0]));
}

// Whether a product whose stock is counted has none left in any size
export const soldOut = (stock: SizeStock | null) => stock !== null && Object.values(stock).every((left) => left <= 0);

// What customers are told about a size: sold out, or how many are left when few are; null otherwise
export function stockNote(left: number | null | undefined) {
  if (left === null || left === undefined) return null;
  if (left <= 0) return "Sold out";
  return left <= LOW_STOCK ? `Only ${left} left` : null;
}
