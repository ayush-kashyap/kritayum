// A product's specifications: the short facts shoppers compare, shown as a table on its page. All are
// optional, as not every product has every one (a dupatta has no sleeves). Shared by the product
// model, the admin API and form, and the product page; holds nothing private.

// In the order the admin form asks for them and the product page lists them. The page also lists the
// colour (asked for with the name) after the product type, and the pack size and country of origin last.
export const SPEC_FIELDS = [
  "productType",
  "pattern",
  "fabric",
  "fabricComposition",
  "fitType",
  "neckType",
  "sleeveLength",
  "garmentLength",
  "occasion",
  "gender",
  "season",
] as const;

export type SpecField = (typeof SPEC_FIELDS)[number];

// Each as text, empty when not given
export type ProductSpecs = Record<SpecField, string>;

// The admin form offers the suggestions as the field is typed in, so the same thing is written the same
// way on every product (and can be filtered by later); anything else can still be typed.
export const SPECS: Record<SpecField, { label: string; max: number; example: string; suggestions: string[] }> = {
  productType: {
    label: "Product type",
    max: 60,
    example: "Casual T-Shirt",
    suggestions: ["T-Shirt", "Casual T-Shirt", "Polo T-Shirt", "Shirt", "Casual Shirt", "Formal Shirt", "Kurta", "Kurta Set", "Kurti", "Top", "Dress", "Saree", "Lehenga", "Jeans", "Trousers", "Shorts", "Hoodie", "Sweatshirt", "Jacket"],
  },
  pattern: {
    label: "Pattern",
    max: 60,
    example: "Horizontal Striped",
    suggestions: ["Solid", "Striped", "Horizontal Striped", "Vertical Striped", "Checked", "Printed", "Graphic Print", "Floral", "Block Print", "Embroidered", "Self Design", "Colourblocked", "Typography"],
  },
  fabric: {
    label: "Fabric",
    max: 80,
    example: "Cotton Blend",
    suggestions: ["Cotton", "Cotton Blend", "Linen", "Linen Blend", "Polyester", "Rayon", "Viscose", "Silk", "Chanderi Silk", "Georgette", "Chiffon", "Crepe", "Denim", "Khadi", "Wool"],
  },
  fabricComposition: {
    label: "Fabric composition",
    max: 120,
    example: "60% Cotton, 40% Polyester",
    suggestions: ["100% Cotton", "60% Cotton, 40% Polyester", "100% Linen", "100% Polyester", "95% Cotton, 5% Elastane"],
  },
  fitType: {
    label: "Fit type",
    max: 40,
    example: "Regular Fit",
    suggestions: ["Regular Fit", "Slim Fit", "Relaxed Fit", "Oversized", "Boxy", "Straight", "A-Line", "Flared"],
  },
  neckType: {
    label: "Neck type",
    max: 40,
    example: "Round Neck",
    suggestions: ["Round Neck", "V-Neck", "Polo Collar", "Henley", "Mandarin Collar", "Spread Collar", "Button-Down Collar", "Hooded", "Boat Neck", "Square Neck", "Sweetheart Neck"],
  },
  sleeveLength: {
    label: "Sleeve length",
    max: 40,
    example: "Half Sleeves",
    suggestions: ["Half Sleeves", "Full Sleeves", "Three-Quarter Sleeves", "Short Sleeves", "Sleeveless", "Cap Sleeves"],
  },
  garmentLength: {
    label: "Length",
    max: 40,
    example: "Regular",
    suggestions: ["Regular", "Crop", "Longline", "Hip Length", "Knee Length", "Calf Length", "Ankle Length", "Floor Length"],
  },
  occasion: {
    label: "Occasion",
    max: 60,
    example: "Casual / Everyday",
    suggestions: ["Casual / Everyday", "Casual", "Formal", "Work", "Party", "Festive", "Wedding", "Lounge", "Sports"],
  },
  gender: {
    label: "Gender",
    max: 20,
    example: "Men",
    suggestions: ["Men", "Women", "Unisex", "Boys", "Girls"],
  },
  season: {
    label: "Season",
    max: 40,
    example: "All Season",
    suggestions: ["All Season", "Summer", "Winter", "Monsoon"],
  },
};

// The most pieces a pack can hold, for "Pack of"
export const MAX_PACK_OF = 99;

// Specifications from a saved product, each as text and empty when not given
export function specsFrom(source: Partial<Record<SpecField, string | null>>): ProductSpecs {
  return Object.fromEntries(SPEC_FIELDS.map((field) => [field, source[field] ?? ""])) as ProductSpecs;
}

// The gender in schema.org's words, for search engines, or null when it isn't one they know
export function suggestedGender(gender: string) {
  const known: Record<string, string> = { men: "male", boys: "male", women: "female", girls: "female", unisex: "unisex" };
  return known[gender.trim().toLowerCase()] ?? null;
}
