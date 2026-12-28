import type { ProductCardView } from "./product-view";

// Shown on the home page only while the shop has no products, so the page shows how it will look.
// They go away by themselves once the first product is added, and never show on the live site
// (see getHomeProducts). Each is drawn as a plain picture in its colour and marked "Sample", so it
// can't pass for something on sale.
const sample = (
  id: number,
  name: string,
  colour: string,
  swatch: string,
  darkSwatch: boolean,
  price: number,
  mrp = price,
): ProductCardView => ({
  id: `sample-${id}`,
  name,
  colour,
  image: null,
  price,
  mrp,
  sample: { swatch, darkSwatch },
});

export const SAMPLE_PRODUCTS: ProductCardView[] = [
  sample(1, "Chikankari Cotton Kurta", "Ivory", "#ece3d0", false, 1499, 2499),
  sample(2, "Linen Co-ord Set", "Mocha", "#7d5c4b", true, 2299, 2999),
  sample(3, "Custom Print T-Shirt", "White", "#f4f1ea", false, 599),
  sample(4, "Block Print Kurta", "Rust", "#a85a3a", true, 1199, 1799),
  sample(5, "Cotton Kurta Pyjama Set", "Sand", "#d9c3aa", false, 1899),
  sample(6, "Embroidered Dupatta", "Beige", "#e2d2b6", false, 799, 1199),
  sample(7, "Kids' Printed Kurta Set", "Mustard", "#c2943a", true, 999, 1399),
  sample(8, "Mandarin Collar Shirt", "Olive", "#717048", true, 1099),
];
