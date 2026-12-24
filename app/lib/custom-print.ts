// Custom prints: products a customer can have printed with their own design. Each product chooses in
// the admin panel whether it can be, where it can be printed and what each place costs. Shared with
// the browser, so it holds nothing private.

// The places a design can go, in the order they're shown
export const PRINT_AREAS = ["front", "back", "left-chest", "left-sleeve", "right-sleeve"] as const;
export type PrintArea = (typeof PRINT_AREAS)[number];

export const isPrintArea = (value: unknown): value is PrintArea => PRINT_AREAS.includes(value as PrintArea);

// What each place is called, a line about it, and how many pixels the design's longer side needs to
// print sharp there (about 150 dots an inch at its usual size)
export const PRINT_AREA_INFO: Record<PrintArea, { label: string; hint: string; sharpPixels: number }> = {
  front: { label: "Front", hint: "A big print across the chest", sharpPixels: 1800 },
  back: { label: "Back", hint: "A big print across the back", sharpPixels: 1800 },
  "left-chest": { label: "Left chest", hint: "A small print, like a logo", sharpPixels: 600 },
  "left-sleeve": { label: "Left sleeve", hint: "A small print on the sleeve", sharpPixels: 500 },
  "right-sleeve": { label: "Right sleeve", hint: "A small print on the sleeve", sharpPixels: 500 },
};

// The most printing one place can cost, in rupees, so a slip of the keyboard isn't charged
export const MAX_PRINT_PRICE = 5000;
// The longest the shop's note to customers and a customer's note to the shop can be
export const PRINT_NOTE_MAX = 300;
export const DESIGN_NOTE_MAX = 300;

// Design files customers can upload, with the file ending each is stored under. Printers take all three.
export const DESIGN_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
export const MAX_DESIGN_MB = 20;
export const MAX_DESIGN_BYTES = MAX_DESIGN_MB * 1024 * 1024;
// The pixels a design's longer side needs at the least, and can have at the most
export const MIN_DESIGN_PIXELS = 300;
export const MAX_DESIGN_PIXELS = 12000;
export const MAX_FILE_NAME = 120;

// How a product can be customised, as the admin panel edits it. Turning it off keeps the places and
// prices, ready for turning it on again.
export type CustomisationSettings = {
  enabled: boolean;
  // In PRINT_AREAS order; price in whole rupees, 0 when printing there is free
  areas: { area: PrintArea; price: number }[];
  // Sold only with a design: it can't be bought plain
  required: boolean;
  // Printed pieces can't be returned or replaced, whatever the product's own policy
  noReturns: boolean;
  // Told to customers beside the upload, like "PNG with a clear background works best"
  note: string;
};

export const NO_CUSTOMISATION: CustomisationSettings = { enabled: false, areas: [], required: false, noReturns: true, note: "" };

// How customers can customise a product: null when it can't be
export type Customisation = Omit<CustomisationSettings, "enabled">;

type SavedCustomisation = {
  enabled?: boolean | null;
  areas?: { area?: string | null; price?: number | null }[] | null;
  required?: boolean | null;
  noReturns?: boolean | null;
  note?: string | null;
} | null | undefined;

// A product's saved customisation, as the admin panel edits it
export function customisationSettings(saved: SavedCustomisation): CustomisationSettings {
  if (!saved) return NO_CUSTOMISATION;
  const areas = PRINT_AREAS.flatMap((area) => {
    const found = saved.areas?.find((option) => option.area === area);
    return found && Number.isInteger(found.price) ? [{ area, price: found.price as number }] : [];
  });
  return {
    enabled: saved.enabled === true,
    areas,
    required: saved.required === true,
    noReturns: saved.noReturns !== false,
    note: saved.note ?? "",
  };
}

// How customers can customise a product now, or null when they can't
export function readCustomisation(saved: SavedCustomisation): Customisation | null {
  const { enabled, ...settings } = customisationSettings(saved);
  return enabled && settings.areas.length > 0 ? settings : null;
}

// What's wrong with the customisation the admin panel sent, or null. Only checked when it's on.
export function customisationProblem(settings: CustomisationSettings) {
  if (settings.note.length > PRINT_NOTE_MAX) return `Keep the note to customers to ${PRINT_NOTE_MAX} characters`;
  if (!settings.enabled) return null;
  if (settings.areas.length === 0) return "Choose at least one place customers can print on";
  if (settings.areas.some(({ price }) => !Number.isInteger(price) || price < 0 || price > MAX_PRINT_PRICE)) {
    return `Enter each printing price in whole rupees, from ₹0 to ₹${MAX_PRINT_PRICE.toLocaleString("en-IN")}`;
  }
  return null;
}

// Why a file can't be uploaded as a design, or null when it can
export function designFileProblem(type: string, bytes: number) {
  if (!DESIGN_TYPES[type]) return "Upload a PNG, JPEG or WebP image";
  if (bytes > MAX_DESIGN_BYTES) return `Upload an image of at most ${MAX_DESIGN_MB} MB`;
  if (bytes <= 0) return "That file is empty";
  return null;
}

// Why an image of this size can't be printed, or null when it can
export function designPixelsProblem(width: number, height: number) {
  const longer = Math.max(width, height);
  if (longer < MIN_DESIGN_PIXELS) {
    return `This image is only ${width} × ${height} pixels, too small to print. Upload one at least ${MIN_DESIGN_PIXELS} pixels across.`;
  }
  if (longer > MAX_DESIGN_PIXELS) {
    return `This image is ${width} × ${height} pixels. Upload one at most ${MAX_DESIGN_PIXELS.toLocaleString("en-IN")} pixels across.`;
  }
  return null;
}

// Whether a design has the pixels to print sharp in this place
export const printsSharp = (area: PrintArea, width: number, height: number) => Math.max(width, height) >= PRINT_AREA_INFO[area].sharpPixels;

// One design in one place, as carts and orders show it: key, its file in the bucket, and url, where
// it's shown from here. price: what printing there added, per piece.
export type PrintView = { area: PrintArea; key: string; url: string; name: string; width: number; height: number; price: number };

// A customer's design for an item: what's printed where, with their note. extra: what printing adds
// to each piece's price.
export type DesignView = { id: string; prints: PrintView[]; note: string; extra: number };

// "Front + Back"
export const printPlaces = (prints: { area: PrintArea }[]) => prints.map(({ area }) => PRINT_AREA_INFO[area].label).join(" + ");

// The return policy of a printed piece that can't be sent back
export const PRINTED_NO_RETURNS = { policy: "none" as const, days: null, note: "Printed with your design" };
