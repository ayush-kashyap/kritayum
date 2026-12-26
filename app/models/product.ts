import "server-only";
import { deleteModel, Schema, model, models, type InferSchemaType } from "mongoose";
import { CATEGORY_SLUG } from "@/app/lib/category-tree";
import { MAX_PRINT_PRICE, MIN_SPOT, PRINT_AREAS, PRINT_NOTE_MAX } from "@/app/lib/custom-print";
import { MAX_RETURN_DAYS, MAX_SHIPPING_FEE, TEXT_LIMITS } from "@/app/lib/product-form";
import { MAX_PACK_OF, SPECS, type SpecField } from "@/app/lib/product-specs";
import { RETURN_POLICIES } from "@/app/lib/product-view";
import { MAX_STOCK } from "@/app/lib/stock";
import {
  MEASURED_ON,
  MEASUREMENT_NAME_MAX,
  SIZE_CHART_NOTE_MAX,
  SIZE_UNITS,
  sizeChartProblem,
  type SizeChart,
} from "@/app/lib/size-chart";

const wholeRupees = {
  validator: (value: number) => Number.isInteger(value),
  message: "Enter the price in whole rupees",
};

// One of the product's specifications, like its pattern: optional text, checked for length
const spec = (field: SpecField) => ({
  type: String,
  trim: true,
  maxlength: [SPECS[field].max, `Keep the ${SPECS[field].label.toLowerCase()} to ${SPECS[field].max} characters`] as [number, string],
});

// What's measured for each size, in inches or centimetres (see size-chart.ts). Checked as a whole,
// so the form shows one message for it.
const sizeChartSchema = new Schema(
  {
    unit: { type: String, enum: SIZE_UNITS, required: true },
    measuredOn: { type: String, enum: MEASURED_ON, required: true },
    measurements: { type: [{ type: String, trim: true, maxlength: MEASUREMENT_NAME_MAX }], default: undefined },
    // Those of the measurements that are sizes in another system, like UK
    sizeSystems: { type: [{ type: String, trim: true, maxlength: MEASUREMENT_NAME_MAX }], default: undefined },
    rows: {
      type: [new Schema({ size: { type: String, required: true }, values: { type: [String], default: [] } }, { _id: false })],
      default: undefined,
    },
    note: { type: String, trim: true, maxlength: SIZE_CHART_NOTE_MAX },
  },
  { _id: false },
);

// A box on a product photo: the photo's key, and the box as fractions of its width and height (see
// PrintSpot in custom-print.ts)
const spotFraction = { type: Number, required: true, min: 0, max: 1 };
const printSpotSchema = new Schema(
  {
    image: { type: String, required: true, trim: true, maxlength: 300 },
    x: spotFraction,
    y: spotFraction,
    w: { ...spotFraction, min: MIN_SPOT },
    h: { ...spotFraction, min: MIN_SPOT },
  },
  { _id: false },
);

// Where customers can print their own design on it, and what each place costs (see custom-print.ts)
const customisationSchema = new Schema(
  {
    enabled: { type: Boolean, default: false },
    areas: {
      type: [
        new Schema(
          {
            area: { type: String, enum: PRINT_AREAS, required: true },
            price: {
              type: Number,
              required: [true, "Enter what printing here costs"],
              min: [0, "A printing price can't be below ₹0"],
              max: [MAX_PRINT_PRICE, `Keep each printing price to ₹${MAX_PRINT_PRICE.toLocaleString("en-IN")} or less`],
              validate: wholeRupees,
            },
            // Where the place is on one of the product's photos, for previews of customers' designs
            spot: { type: printSpotSchema, default: undefined },
          },
          { _id: false },
        ),
      ],
      default: undefined,
    },
    required: { type: Boolean, default: false },
    noReturns: { type: Boolean, default: true },
    note: { type: String, trim: true, maxlength: [PRINT_NOTE_MAX, `Keep the note to customers to ${PRINT_NOTE_MAX} characters`] },
  },
  { _id: false },
);

// The chart as plain data, to check: Mongoose hands validators its own document, whose fields
// don't copy with a spread
function plainChart(chart: unknown): SizeChart {
  const data = (
    chart && typeof (chart as { toObject?: unknown }).toObject === "function" ? (chart as { toObject: () => unknown }).toObject() : chart
  ) as Partial<SizeChart>;
  return {
    unit: data.unit as SizeChart["unit"],
    measuredOn: data.measuredOn as SizeChart["measuredOn"],
    measurements: data.measurements ?? [],
    sizeSystems: data.sizeSystems ?? [],
    rows: (data.rows ?? []).map((row) => ({ size: row.size, values: row.values ?? [] })),
    note: data.note ?? "",
  };
}

// Something the shop sells, in one colour. The cart looks up names, photos, sizes and prices
// here, so what customers pay always comes from the shop and never from their browser.
const productSchema = new Schema(
  {
    name: { type: String, required: [true, "Enter the product's name"], trim: true, maxlength: 120 },
    // Its part of the product page's address
    slug: {
      type: String,
      required: [true, "Enter the product's slug"],
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 120,
      match: [CATEGORY_SLUG, "Use lowercase letters, digits and single hyphens, like silk-kurta-maroon"],
    },
    colour: { type: String, trim: true, maxlength: 40 },
    // Photos as their keys in the R2 bucket ("products/<id>.png"), best first; older ones may be full
    // addresses (see imageKey in app/lib/product-view.ts). The cart shows the first.
    images: { type: [String], default: [] },
    // What the customer pays
    price: { type: Number, required: [true, "Enter the price"], min: [1, "Enter a price of at least ₹1"], validate: wholeRupees },
    // The printed price before the discount. Leave it out when there's no discount.
    mrp: {
      type: Number,
      validate: [
        wholeRupees,
        {
          validator(this: { price?: number }, value: number) {
            return this.price === undefined || value >= this.price;
          },
          message: "The MRP can't be less than the price",
        },
      ],
    },
    // What shipping it costs, in rupees: added once to an order that has it, however many pieces or
    // sizes of it are bought (see shippingFor in cart-rules.ts). Left out when it ships free.
    shippingFee: {
      type: Number,
      min: [0, "The shipping fee can't be below ₹0"],
      max: [MAX_SHIPPING_FEE, `Keep the shipping fee to ₹${MAX_SHIPPING_FEE.toLocaleString("en-IN")} or less`],
      validate: { validator: (value: number) => Number.isInteger(value), message: "Enter the shipping fee in whole rupees" },
    },
    // The sizes it comes in, like ["S", "M", "L"], or ["One Size"]
    sizes: {
      type: [{ type: String, trim: true, maxlength: 30 }],
      validate: {
        validator: (sizes: string[]) => sizes.length > 0 && new Set(sizes).size === sizes.length,
        message: "Give at least one size, each only once",
      },
    },
    // Its size chart, when it has one
    sizeChart: {
      type: sizeChartSchema,
      default: undefined,
      validate: {
        validator: (chart: unknown) => !chart || sizeChartProblem(plainChart(chart)) === null,
        message: (props: { value: unknown }) => sizeChartProblem(plainChart(props.value)) ?? "Check the size chart",
      },
    },
    // Where it's listed: a category's path in the shop's menu, like /women/western-wear/tops. The
    // admin API checks it against the menu. Products added before categories have none.
    category: { type: String, trim: true, maxlength: 200 },
    description: {
      type: String,
      trim: true,
      maxlength: [TEXT_LIMITS.description, `Keep the description to ${TEXT_LIMITS.description.toLocaleString("en-IN")} characters`],
    },
    // Its specifications, shown as a table on its page (see product-specs.ts)
    productType: spec("productType"), // Like "Casual T-Shirt"
    pattern: spec("pattern"), // Like "Horizontal Striped"
    fabric: spec("fabric"), // Like "Cotton Blend"
    fabricComposition: spec("fabricComposition"), // Like "60% Cotton, 40% Polyester"
    fitType: spec("fitType"), // Like "Regular Fit"
    neckType: spec("neckType"), // Like "Round Neck"
    sleeveLength: spec("sleeveLength"), // Like "Half Sleeves"
    garmentLength: spec("garmentLength"), // Like "Regular"
    occasion: spec("occasion"), // Like "Casual / Everyday"
    gender: spec("gender"), // Like "Men"
    season: spec("season"), // Like "All Season"
    // How many pieces come together, like 3 for a pack of 3. Left out when not given.
    packOf: {
      type: Number,
      min: [1, "A pack has at least 1 piece"],
      max: [MAX_PACK_OF, `Enter at most ${MAX_PACK_OF} pieces`],
      validate: { validator: (count: number) => Number.isInteger(count), message: "Enter a whole number of pieces" },
    },
    // Like "Machine wash cold, dry in shade"
    care: { type: String, trim: true, maxlength: [TEXT_LIMITS.care, `Keep the care instructions to ${TEXT_LIMITS.care} characters`] },
    // Indian law asks online shops to show where a product is made
    countryOfOrigin: {
      type: String,
      trim: true,
      default: "India",
      maxlength: [TEXT_LIMITS.countryOfOrigin, `Keep the country to ${TEXT_LIMITS.countryOfOrigin} characters`],
    },
    // How it can be sent back after delivery: "return" or "exchange" (only) within returnDays, or
    // "none", for things like custom prints. Products added before this was asked have none, and
    // their page says nothing about returns until one is chosen.
    returnPolicy: {
      type: String,
      enum: { values: RETURN_POLICIES, message: "Choose whether it can be returned" },
    },
    returnDays: {
      type: Number,
      required: [
        function (this: { returnPolicy?: string | null }) {
          return this.returnPolicy === "return" || this.returnPolicy === "exchange";
        },
        "Enter within how many days of delivery",
      ],
      min: [1, "Allow at least 1 day"],
      max: [MAX_RETURN_DAYS, `Allow at most ${MAX_RETURN_DAYS} days`],
      validate: { validator: (days: number) => Number.isInteger(days), message: "Enter a whole number of days" },
    },
    // Conditions, like "Unworn, with tags on"
    returnNote: {
      type: String,
      trim: true,
      maxlength: [TEXT_LIMITS.returnNote, `Keep the conditions to ${TEXT_LIMITS.returnNote} characters`],
    },
    // Whether its pieces are counted. When they are, a size with none left can't be bought; orders
    // take from it when placed (or paid for online) and give back when cancelled (see app/lib/stock-moves.ts).
    trackStock: { type: Boolean, default: false },
    // Pieces left of each size. Kept while counting is off, ready for turning it on again.
    stock: {
      type: [
        new Schema(
          {
            size: { type: String, required: true, trim: true, maxlength: 30 },
            quantity: {
              type: Number,
              required: true,
              max: [MAX_STOCK, `Keep each size's stock to ${MAX_STOCK.toLocaleString("en-IN")} or fewer`],
              validate: { validator: (count: number) => Number.isInteger(count), message: "Enter whole pieces" },
            },
          },
          { _id: false },
        ),
      ],
      default: undefined,
      validate: {
        validator: (rows: { size: string }[]) => new Set(rows.map(({ size }) => size)).size === rows.length,
        message: "Give each size's stock once",
      },
    },
    // Whether customers can print their own design on it. Left out when it was never turned on.
    customisation: {
      type: customisationSchema,
      default: undefined,
      validate: {
        validator: (value: { enabled?: boolean; areas?: { area: string }[] } | null) => {
          const areas = value?.areas ?? [];
          return new Set(areas.map(({ area }) => area)).size === areas.length && (!value?.enabled || areas.length > 0);
        },
        message: "Choose at least one place customers can print on, each once",
      },
    },
    // Hidden products can't be added to carts, and carts show them as no longer available
    visible: { type: Boolean, default: true },
  },
  { timestamps: true },
);

// For a product page's "You may also like": the newest products in a category or department
productSchema.index({ category: 1, createdAt: -1 });

export type Product = InferSchemaType<typeof productSchema>;

const createProductModel = () => model("Product", productSchema);

// Made once. In development a hot reload runs this file again, and the model is made afresh so
// schema changes apply: an old one would silently drop fields added since the server started.
if (models.Product && process.env.NODE_ENV !== "production") deleteModel("Product");
export const ProductModel =
  (models.Product as ReturnType<typeof createProductModel> | undefined) ?? createProductModel();
