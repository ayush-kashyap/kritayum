import "server-only";
import type { Types } from "mongoose";
import { after } from "next/server";
import { OBJECT_ID } from "@/app/lib/cart-lines";
import {
  DESIGN_NOTE_MAX,
  DESIGN_TYPES,
  designFileProblem,
  designPixelsProblem,
  isPrintArea,
  MAX_DESIGN_BYTES,
  MAX_FILE_NAME,
  PRINT_AREA_INFO,
  PRINT_AREAS,
  readCustomisation,
  type Customisation,
  type DesignView,
  type PrintArea,
} from "@/app/lib/custom-print";
import { requireDatabase } from "@/app/lib/db";
import {
  deleteStoredDesign,
  deleteStoredFiles,
  designFolder,
  designUploadLink,
  designUrl,
  isDesignKeyOf,
  listStoredFiles,
  readStoredDesign,
} from "@/app/lib/r2";
import { waitText } from "@/app/lib/http";
import { LIMITS, takeRateLimits } from "@/app/lib/rate-limit";
import { DesignModel } from "@/app/models/design";
import { OrderModel } from "@/app/models/order";
import { ProductModel } from "@/app/models/product";

// Customers' own designs for custom prints. A design is uploaded straight from the browser to R2,
// one image for each place, then saved with the cart item when it's added to the cart. Only
// signed-in customers can upload, so every design belongs to an account.


type Problem = { problem: true; status: number; reason: string; error: string; area?: PrintArea };
const problem = (status: number, reason: string, error: string, area?: PrintArea): Problem => ({
  problem: true,
  status,
  reason,
  error,
  ...(area ? { area } : {}),
});

export const isDesignProblem = (value: unknown): value is Problem => typeof value === "object" && value !== null && "problem" in value;

export function designProblemResponse({ status, reason, error, area }: Problem) {
  return Response.json({ error, reason, ...(area ? { area } : {}) }, { status, headers: { "Cache-Control": "no-store" } });
}

// The product with how it can be customised now, if it's for sale
export async function findCustomisableProduct(productId: string) {
  await requireDatabase();
  const product = await ProductModel.findOne({ _id: productId, visible: true }, { sizes: 1, customisation: 1 }).lean();
  return product ? { sizes: product.sizes, customisation: readCustomisation(product.customisation) } : null;
}

const notCustomisable = () => problem(409, "not-customisable", "This product can't be printed with your own design any more. Reload the page to see it as it is now.");
const areaGone = (area: PrintArea) =>
  problem(409, "area-unavailable", `Printing on the ${PRINT_AREA_INFO[area].label.toLowerCase()} isn't offered any more. Reload the page to see the choices now.`, area);

// A link to upload one image of a design for a product: { productId, area, type, bytes }
export async function startDesignUpload(userId: Types.ObjectId, body: Record<string, unknown>) {
  const { productId, area, type, bytes } = body;
  if (typeof productId !== "string" || !OBJECT_ID.test(productId) || !isPrintArea(area)) {
    return problem(400, "invalid-request", "Say which product and which place the design is for.");
  }
  if (typeof type !== "string" || typeof bytes !== "number" || !Number.isInteger(bytes)) {
    return problem(400, "invalid-file", "Choose an image to upload.", area);
  }
  const fileProblem = designFileProblem(type, bytes);
  if (fileProblem) return problem(400, "invalid-file", fileProblem, area);

  const product = await findCustomisableProduct(productId);
  if (!product) return problem(404, "unavailable", "This product isn't for sale any more.");
  if (!product.customisation) return notCustomisable();
  if (!product.customisation.areas.some((offered) => offered.area === area)) return areaGone(area);

  // So one customer can't fill up the bucket: 40 images an hour, 150 a day
  const limit = await takeRateLimits([
    [LIMITS.designUploadsPerAccount, String(userId)],
    [LIMITS.designUploadsPerAccountDaily, String(userId)],
  ]);
  if (!limit.allowed) {
    return problem(429, "too-many-uploads", `You've uploaded a lot of images just now. Try again in ${waitText(limit.retryAfterSeconds)}.`, area);
  }
  const link = await designUploadLink(String(userId), type, bytes);
  if (!link) return problem(503, "uploads-off", "Uploading designs isn't available right now. Try again later.", area);
  return link;
}

export type DesignInput = { prints: { area: PrintArea; key: string; name: string }[]; note: string };

// The file name as the customer will recognise it, without anything that could upset a page or email
const tidyFileName = (name: string) =>
  name
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_FILE_NAME) || "Design";

// A design as the browser sends it with a cart item, checked for shape: { prints: [{ area, key, name }], note? }
export function readDesignInput(value: unknown): DesignInput | Problem {
  const invalid = problem(400, "invalid-design", "Upload your design again, then add it to your cart.");
  if (typeof value !== "object" || value === null || Array.isArray(value)) return invalid;
  const { prints, note = "" } = value as Record<string, unknown>;
  if (!Array.isArray(prints) || prints.length === 0 || prints.length > PRINT_AREAS.length) return invalid;
  const read: DesignInput["prints"] = [];
  for (const print of prints) {
    if (typeof print !== "object" || print === null) return invalid;
    const { area, key, name } = print as Record<string, unknown>;
    if (!isPrintArea(area) || typeof key !== "string" || key.length > 200 || typeof name !== "string") return invalid;
    if (read.some((other) => other.area === area)) return invalid;
    read.push({ area, key, name: tidyFileName(name) });
  }
  if (typeof note !== "string") return invalid;
  const tidyNote = note.replace(/\r\n?/g, "\n").trim();
  if (tidyNote.length > DESIGN_NOTE_MAX) return problem(400, "note-too-long", `Keep your note to ${DESIGN_NOTE_MAX} characters.`);
  return { prints: read.sort((a, b) => PRINT_AREAS.indexOf(a.area) - PRINT_AREAS.indexOf(b.area)), note: tidyNote };
}

// Why the design can't be printed on the product now, or null: the product can't be customised, or
// not in one of the design's places
export function designPlacesProblem(customisation: Customisation | null, input: DesignInput) {
  if (!customisation) return notCustomisable();
  const missing = input.prints.find(({ area }) => !customisation.areas.some((offered) => offered.area === area));
  return missing ? areaGone(missing.area) : null;
}

// Saves a customer's design for a product, once every image is checked in the bucket: that it's
// theirs, finished uploading, really an image of the type it was uploaded as, and printable.
// An image that isn't is deleted. Returns the design's id.
export async function saveDesign(userId: Types.ObjectId, productId: string, customisation: Customisation | null, input: DesignInput) {
  const placesProblem = designPlacesProblem(customisation, input);
  if (placesProblem) return placesProblem;
  const owner = String(userId);
  if (input.prints.some(({ key }) => !isDesignKeyOf(key, owner))) {
    return problem(400, "invalid-design", "Upload your design again, then add it to your cart.");
  }

  const stored = await Promise.all(input.prints.map(({ key }) => readStoredDesign(key)));
  const prints = [];
  for (const [index, print] of input.prints.entries()) {
    const file = stored[index];
    const place = PRINT_AREA_INFO[print.area].label.toLowerCase();
    if (file === null) return problem(400, "design-missing", `Your design for the ${place} didn't finish uploading. Upload it again.`, print.area);
    const extension = print.key.split(".").pop();
    const fileProblem =
      file === "unreadable" || DESIGN_TYPES[file.type] !== extension
        ? `Your design for the ${place} isn't a PNG, JPEG or WebP image. Upload another.`
        : file.bytes > MAX_DESIGN_BYTES
          ? designFileProblem(file.type, file.bytes)
          : designPixelsProblem(file.width, file.height);
    if (fileProblem || file === "unreadable") {
      await deleteStoredDesign(print.key);
      return problem(400, "invalid-file", fileProblem ?? "Upload another image.", print.area);
    }
    prints.push({ ...print, type: file.type, bytes: file.bytes, width: file.width, height: file.height });
  }

  await requireDatabase();
  const design = await DesignModel.create({ user: userId, product: productId, prints, note: input.note || undefined });
  return { id: String(design._id) };
}

// Of these designs of the customer's, the one that's the same as this: the same images in the same
// places, with the same note. null when none is.
export async function findSameDesign(userId: Types.ObjectId, ids: string[], input: DesignInput) {
  if (ids.length === 0) return null;
  await requireDatabase();
  const rows = await DesignModel.find({ _id: { $in: ids }, user: userId }, { prints: 1, note: 1 }).lean();
  const wanted = JSON.stringify(input.prints.map(({ area, key }) => [area, key]));
  const same = rows.find(
    (row) =>
      (row.note ?? "") === input.note &&
      JSON.stringify(
        [...row.prints].sort((a, b) => PRINT_AREAS.indexOf(a.area as PrintArea) - PRINT_AREAS.indexOf(b.area as PrintArea)).map(({ area, key }) => [area, key]),
      ) === wanted,
  );
  return same ? String(same._id) : null;
}

type DesignRow = {
  _id: unknown;
  prints: { area: string; key: string; name: string; width: number; height: number }[];
  note?: string | null;
};

// The customer's designs with these ids; others' are left out
export async function findDesigns(userId: Types.ObjectId, ids: string[]) {
  if (ids.length === 0) return new Map<string, DesignRow>();
  await requireDatabase();
  const rows = await DesignModel.find({ _id: { $in: ids }, user: userId }, { prints: 1, note: 1 }).lean<DesignRow[]>();
  return new Map(rows.map((row) => [String(row._id), row]));
}

// A design as carts show it, priced by the product's printing prices now. null when it can't be
// bought: the product can't be customised any more, or not in one of the design's places.
export function toDesignView(design: DesignRow, customisation: Customisation | null): DesignView | null {
  if (!customisation) return null;
  const prints = [];
  for (const print of design.prints) {
    const offered = customisation.areas.find(({ area }) => area === print.area);
    if (!offered) return null;
    prints.push({
      area: offered.area,
      key: print.key,
      url: designUrl(print.key),
      name: print.name,
      width: print.width,
      height: print.height,
      price: offered.price,
      spot: offered.spot,
    });
  }
  return { id: String(design._id), prints, note: design.note ?? "", extra: prints.reduce((total, print) => total + print.price, 0) };
}

// Forgets a design saved for a cart item that couldn't be added after all. Its images stay, so
// adding it again works without uploading them again.
export async function forgetDesign(id: string) {
  await DesignModel.deleteOne({ _id: id });
}

// When an account is deleted: deletes the customer's saved designs, then, once the answer has gone,
// every image they uploaded (saved in a design or not) that none of their orders prints. Orders keep
// theirs, for the shop's records. A file that can't be deleted is logged.
export async function deleteAccountDesigns(userId: Types.ObjectId) {
  await requireDatabase();
  const owner = String(userId);
  const designs = await DesignModel.find({ user: userId }, { "prints.key": 1 }).lean();
  const printedKeys: unknown[] = await OrderModel.distinct("items.design.prints.key", { user: userId });
  const printed = new Set(printedKeys.filter((key) => typeof key === "string"));
  await DesignModel.deleteMany({ user: userId });
  const saved = designs.flatMap((design) => design.prints.map(({ key }) => key));
  after(async () => {
    try {
      const uploaded = await listStoredFiles(designFolder(owner));
      const unused = [...new Set([...saved, ...uploaded])].filter((key) => isDesignKeyOf(key, owner) && !printed.has(key));
      const failed = await deleteStoredFiles(unused);
      if (failed > 0) console.error(`${failed} of ${unused.length} design images of a deleted account are still in R2`);
    } catch (error) {
      console.error("Couldn't delete the design images of a deleted account:", error);
    }
  });
}
