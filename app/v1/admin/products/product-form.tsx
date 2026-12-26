"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Eye,
  FileText,
  FolderTree,
  ImageUp,
  Images,
  IndianRupee,
  Palette,
  LoaderCircle,
  Plus,
  RotateCcw,
  Ruler,
  TableProperties,
  Tag,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type DragEvent, type FormEvent, type KeyboardEvent } from "react";
import { Section } from "@/app/(shop)/account/account-ui";
import {
  fieldErrorClass,
  hintClass,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/app/components/forms/styles";
import Select from "@/app/components/forms/select";
import SubmitButton from "@/app/components/forms/submit-button";
import { GENERIC_ERROR, sendJson } from "@/app/lib/api-client";
import { categoryLabel, findCategory, isProductCategory, type MenuCategory } from "@/app/lib/category-tree";
import PrintAreaIcon from "@/app/components/print-area-icon";
import { formatRupees } from "@/app/lib/cart-rules";
import {
  customisationSettings,
  MAX_PRINT_PRICE,
  PRINT_AREA_INFO,
  PRINT_AREAS,
  PRINT_NOTE_MAX,
  type CustomisationSettings,
  type PrintArea,
  type PrintSpot,
} from "@/app/lib/custom-print";
import {
  MAX_PHOTO_BYTES,
  MAX_RETURN_DAYS,
  MAX_PHOTO_MB,
  MAX_PHOTOS,
  MAX_SIZES,
  PHOTO_TYPES,
  photoProblem,
  SIZE_PRESETS,
  slugFrom,
  TEXT_LIMITS,
  type AdminProduct,
} from "@/app/lib/product-form";
import { MAX_PACK_OF, SPEC_FIELDS, SPECS, specsFrom, type ProductSpecs } from "@/app/lib/product-specs";
import { imageUrl, percentOff, returnSummary, type ReturnPolicy } from "@/app/lib/product-view";
import { stockNote } from "@/app/lib/stock";
import DescriptionEditor from "./description-editor";
import PrintSpotEditor from "./print-spot-editor";
import SizeChartEditor, { chartFrom, draftFrom, type SizeChartDraft } from "./size-chart-editor";

// The specifications are text as typed, empty when not filled in
type Values = ProductSpecs & {
  name: string;
  colour: string;
  slug: string;
  // Prices as typed: digits only, empty when not filled in
  price: string;
  mrp: string;
  shippingFee: string;
  sizes: string[];
  // Whether stock is counted, and each size's pieces left as typed: digits only, empty until entered
  // (each size needs a count while stock is counted; 0 is one)
  trackStock: boolean;
  stock: Record<string, string>;
  // null when it has none
  sizeChart: SizeChartDraft | null;
  images: string[];
  // The deepest menu level chosen so far, like /women/western-wear; empty when none
  category: string;
  description: string;
  care: string;
  countryOfOrigin: string;
  // Digits only, empty when not filled in
  packOf: string;
  // Empty until one is chosen: products added before return policies have none
  returnPolicy: ReturnPolicy | "";
  // Days as typed: digits only, empty when not filled in
  returnDays: string;
  returnNote: string;
  customisation: CustomisationDraft;
  visible: boolean;
};

// The custom print settings as typed: every place, chosen or not, with its price as digits (empty
// when not filled in) and where it is on a photo, so unticking a place and ticking it again keeps both
type CustomisationDraft = Omit<CustomisationSettings, "areas"> & {
  areas: Record<PrintArea, { on: boolean; price: string; spot: PrintSpot | null }>;
};

function customisationDraft(settings: CustomisationSettings): CustomisationDraft {
  const areas = Object.fromEntries(
    PRINT_AREAS.map((area) => {
      const found = settings.areas.find((option) => option.area === area);
      return [area, { on: Boolean(found), price: found ? String(found.price) : "", spot: found?.spot ?? null }];
    }),
  ) as CustomisationDraft["areas"];
  return { ...settings, areas };
}

// What the form sends: the places ticked, with their prices and where they are on a photo still there.
// Turned off, a place without a price is left out rather than refused, so it can be saved half set up.
function customisationBody(draft: CustomisationDraft, images: string[]) {
  return {
    enabled: draft.enabled,
    areas: PRINT_AREAS.filter((area) => draft.areas[area].on && (draft.enabled || draft.areas[area].price !== "")).map((area) => ({
      area,
      price: draft.areas[area].price === "" ? null : Number(draft.areas[area].price),
      spot: draft.areas[area].spot && images.includes(draft.areas[area].spot.image) ? draft.areas[area].spot : null,
    })),
    required: draft.required,
    noReturns: draft.noReturns,
    note: draft.note.trim(),
  };
}

// In the order they appear, so the first one with a problem gets focus
const FIELDS = [
  "name",
  "colour",
  "slug",
  "category",
  "price",
  "mrp",
  "shippingFee",
  "sizes",
  "trackStock",
  "stock",
  "sizeChart",
  "images",
  "description",
  "care",
  "countryOfOrigin",
  ...SPEC_FIELDS,
  "packOf",
  "returnPolicy",
  "returnDays",
  "returnNote",
  "customisation",
  "visible",
] as const;
type Field = (typeof FIELDS)[number];

function valuesFrom(product?: AdminProduct): Values {
  if (!product) {
    return {
      name: "",
      colour: "",
      slug: "",
      price: "",
      mrp: "",
      shippingFee: "",
      sizes: [],
      // Counted unless the admin ticks No stock count needed
      trackStock: true,
      stock: {},
      sizeChart: null,
      images: [],
      category: "",
      description: "",
      care: "",
      countryOfOrigin: "India",
      ...specsFrom({}),
      packOf: "",
      returnPolicy: "",
      returnDays: "",
      returnNote: "",
      customisation: customisationDraft(customisationSettings(null)),
      visible: true,
    };
  }
  return {
    name: product.name,
    colour: product.colour,
    slug: product.slug,
    price: String(product.price),
    mrp: product.mrp === null ? "" : String(product.mrp),
    shippingFee: product.shippingFee === null ? "" : String(product.shippingFee),
    sizes: product.sizes,
    trackStock: product.trackStock,
    stock: Object.fromEntries(Object.entries(product.stock).map(([size, left]) => [size, String(Math.max(0, left))])),
    sizeChart: draftFrom(product.sizeChart),
    images: product.images,
    category: product.category ?? "",
    description: product.description,
    care: product.care,
    countryOfOrigin: product.countryOfOrigin,
    ...specsFrom(product),
    packOf: product.packOf === null ? "" : String(product.packOf),
    returnPolicy: product.returnPolicy ?? "",
    returnDays: product.returnDays === null ? "" : String(product.returnDays),
    returnNote: product.returnNote,
    customisation: customisationDraft(product.customisation),
    visible: product.visible,
  };
}

// The three menu levels a product's category is chosen from: the departments that have categories
// (Sale and the like are lists the shop makes itself), then the chosen one's categories, then theirs.
// A path no longer in the menu counts as nothing chosen.
function categoryLevels(categories: MenuCategory[], path: string) {
  const known = path === "" || findCategory(categories, path) !== null;
  const parts = known ? path.split("/").filter(Boolean) : [];
  const [department, group, leaf] = [1, 2, 3].map((depth) => (parts.length >= depth ? `/${parts.slice(0, depth).join("/")}` : ""));
  const groups = department ? (findCategory(categories, department)?.category.children ?? []) : [];
  const leaves = group ? (findCategory(categories, group)?.category.children ?? []) : [];
  return {
    known,
    levels: [
      { id: "product-category", label: "Department", options: categories.filter((top) => top.children.length > 0), value: department, parent: "", empty: "Choose…" },
      { id: "product-category-group", label: "Category", options: groups, value: group, parent: department, empty: department ? "Choose…" : "Pick a department first" },
      {
        id: "product-category-leaf",
        label: "Subcategory",
        options: leaves,
        value: leaf,
        parent: group,
        empty: !group ? "Pick a category first" : leaves.length === 0 ? "None" : "Choose…",
      },
    ],
  };
}

const sameValues = (a: Values, b: Values) => JSON.stringify(a) === JSON.stringify(b);

// Preset sizes in their usual order, then the ones typed in, in the order they were added
function orderSizes(sizes: string[]) {
  const custom = sizes.filter((size) => !SIZE_PRESETS.includes(size));
  return [...SIZE_PRESETS.filter((size) => sizes.includes(size)), ...custom];
}

// The first size's stock box has the field's own id, so a stock problem with no size to point at focuses it
const stockInputId = (index: number) => (index === 0 ? "product-stock" : `product-stock-${index}`);

const onlyDigits = (text: string) => text.replace(/\D/g, "").slice(0, 7);

// The ways a product can be returned, as the admin chooses between them
const RETURN_CHOICES: { value: ReturnPolicy; label: string; hint: string }[] = [
  { value: "return", label: "Returnable", hint: "Customers can send it back for a refund." },
  { value: "exchange", label: "Exchange only", hint: "Customers can swap it, but don't get their money back." },
  { value: "none", label: "Not returnable", hint: "The sale is final, as is usual for custom prints." },
];

// Why a chosen file can't be uploaded, or null when it can
function fileProblem(file: File) {
  if (!PHOTO_TYPES[file.type]) return `${file.name} isn't a JPEG, PNG, WebP or AVIF photo.`;
  if (file.size > MAX_PHOTO_BYTES) return `${file.name} is over ${MAX_PHOTO_MB} MB.`;
  if (file.size === 0) return `${file.name} is empty.`;
  return null;
}

// Sends one photo to R2 through an upload link from the site, and gives its key in the bucket, which
// the product saves
async function uploadPhoto(file: File) {
  const { status, data } = await sendJson<{ uploadUrl: string; key: string }>("/api/admin/photo-uploads", "POST", {
    type: file.type,
    size: file.size,
  });
  if (status !== 200 || !data.uploadUrl || !data.key) throw new Error(data.fields?.images ?? data.error ?? GENERIC_ERROR);
  let response: Response;
  try {
    response = await fetch(data.uploadUrl, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
  } catch {
    throw new Error("R2 couldn't be reached. Check your connection, and that the bucket's CORS policy allows this site.");
  }
  if (!response.ok) {
    throw new Error(
      response.status === 403 ? "R2 refused it. Check the R2 keys in .env.local." : `R2 answered with error ${response.status}. Try again.`,
    );
  }
  return data.key;
}

let nextUploadId = 0;

const chipClass =
  "cursor-pointer rounded-full border px-4 py-1.5 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

// Adds a product, or edits one. Saving shows the change in the shop at once.
export default function ProductForm(props: { product?: AdminProduct; categories: MenuCategory[]; canUpload: boolean }) {
  // Next keeps a page that's been left alive but hidden, with whatever was typed in it. Once a product
  // is added, the form starts over as soon as it's out of sight, so "Add product" opens empty next time
  // (the Back button included). Left without saving, it keeps what was typed.
  const [round, setRound] = useState(0);
  const added = useRef(false);
  useEffect(
    () => () => {
      if (!added.current) return;
      added.current = false;
      setRound((current) => current + 1);
    },
    [],
  );
  return (
    <ProductFields
      key={round}
      {...props}
      onAdded={() => {
        added.current = true;
      }}
    />
  );
}

function ProductFields({ product, categories, canUpload, onAdded }: {
  product?: AdminProduct;
  categories: MenuCategory[];
  canUpload: boolean;
  onAdded: () => void;
}) {
  const router = useRouter();
  const isNew = !product;
  const [saved, setSaved] = useState(() => valuesFrom(product));
  const [values, setValues] = useState(saved);
  // The stock as it was when the form opened or was last saved: what's sent is the change from it, so
  // pieces sold meanwhile aren't lost
  const [stockFrom, setStockFrom] = useState<Record<string, number>>(() => product?.stock ?? {});
  // A new product's slug follows its name and colour until someone types in it
  const [slugTyped, setSlugTyped] = useState(!isNew);
  const [customSize, setCustomSize] = useState("");
  const [sizeError, setSizeError] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [brokenPhotos, setBrokenPhotos] = useState<Set<string>>(() => new Set());
  // Photos on their way to R2, in the order they were chosen
  const [uploading, setUploading] = useState<{ id: number; name: string }[]>([]);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<Field, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const changed = !sameValues(values, saved);

  function update(patch: Partial<Values>, field: Field) {
    setValues((current) => {
      const next = { ...current, ...patch };
      if (!slugTyped && (field === "name" || field === "colour")) next.slug = slugFrom(next.name, next.colour);
      return next;
    });
    setFieldErrors((errors) => ({ ...errors, [field]: undefined, ...(field === "name" || field === "colour" ? { slug: undefined } : {}) }));
    setError(null);
    setNotice(null);
  }

  function toggleSize(size: string) {
    const sizes = values.sizes.includes(size) ? values.sizes.filter((s) => s !== size) : [...values.sizes, size];
    update({ sizes: orderSizes(sizes) }, "sizes");
    setSizeError(null);
  }

  function addCustomSize() {
    const size = customSize.trim().replace(/\s+/g, " ");
    if (!size) return setSizeError("Type a size first, like 28 or 2-3 Y");
    if (size.length > 30) return setSizeError("Keep a size to 30 characters");
    if (values.sizes.some((s) => s.toLowerCase() === size.toLowerCase())) return setSizeError("That size is already added");
    if (values.sizes.length >= MAX_SIZES) return setSizeError(`Give at most ${MAX_SIZES} sizes`);
    update({ sizes: orderSizes([...values.sizes, size]) }, "sizes");
    setCustomSize("");
    setSizeError(null);
  }

  // Uploads the chosen photos side by side, then adds the ones that made it, in the order chosen
  async function uploadPhotos(files: File[]) {
    if (files.length === 0) return;
    const problems = files.map(fileProblem).filter((problem) => problem !== null);
    let ready = files.filter((file) => !fileProblem(file));
    const room = MAX_PHOTOS - values.images.length - uploading.length;
    if (ready.length > room) {
      problems.push(
        room > 0
          ? `A product has at most ${MAX_PHOTOS} photos, so only the first ${room} of these were uploaded.`
          : `A product has at most ${MAX_PHOTOS} photos. Remove one to add another.`,
      );
      ready = ready.slice(0, Math.max(room, 0));
    }
    setPhotoError(problems.length > 0 ? problems.join("\n") : null);
    if (ready.length === 0) return;

    const batch = ready.map((file) => ({ id: nextUploadId++, name: file.name, file }));
    setUploading((current) => [...current, ...batch.map(({ id, name }) => ({ id, name }))]);
    const results = await Promise.all(
      batch.map(({ file }) =>
        uploadPhoto(file).then(
          (key) => ({ key }),
          (error: Error) => ({ problem: `${file.name} wasn't uploaded: ${error.message}` }),
        ),
      ),
    );
    setUploading((current) => current.filter((item) => !batch.some(({ id }) => id === item.id)));
    const keys = results.flatMap((result) => ("key" in result ? [result.key] : []));
    const failed = results.flatMap((result) => ("problem" in result ? [result.problem] : []));
    if (failed.length > 0) setPhotoError((current) => [current, ...failed].filter(Boolean).join("\n"));
    if (keys.length === 0) return;
    // Photos may have been removed or moved while these uploaded, so they're added to what's there now
    setValues((current) => ({ ...current, images: [...current.images, ...keys].slice(0, MAX_PHOTOS) }));
    setFieldErrors((errors) => ({ ...errors, images: undefined }));
    setError(null);
    setNotice(null);
  }

  // A photo dropped beside the drop area would otherwise open in the tab, losing unsaved changes
  useEffect(() => {
    if (!canUpload) return;
    const keepFile = (event: globalThis.DragEvent) => {
      if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
    };
    window.addEventListener("dragover", keepFile);
    window.addEventListener("drop", keepFile);
    return () => {
      window.removeEventListener("dragover", keepFile);
      window.removeEventListener("drop", keepFile);
    };
  }, [canUpload]);

  const draggingFiles = (event: DragEvent) => event.dataTransfer.types.includes("Files");

  function movePhoto(index: number, by: -1 | 1) {
    const images = [...values.images];
    [images[index], images[index + by]] = [images[index + by], images[index]];
    update({ images }, "images");
  }

  // Enter in the size box adds what's typed, rather than saving the whole form
  const addOnEnter = (add: () => void) => (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    add();
  };

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    setFieldErrors({});
    const body = {
      name: values.name,
      slug: values.slug,
      colour: values.colour.trim() || null,
      price: values.price === "" ? null : Number(values.price),
      mrp: values.mrp === "" ? null : Number(values.mrp),
      shippingFee: values.shippingFee === "" ? null : Number(values.shippingFee),
      sizes: values.sizes,
      trackStock: values.trackStock,
      // Only while it's counted: turned off, the counts stay as they are. Sizes left empty aren't sent,
      // and the shop asks for them.
      ...(values.trackStock
        ? {
            stock: Object.fromEntries(
              values.sizes
                .filter((size) => (values.stock[size] ?? "") !== "")
                .map((size) => [size, { from: size in stockFrom ? Math.max(0, stockFrom[size]) : null, to: Number(values.stock[size]) }]),
            ),
          }
        : {}),
      sizeChart: values.sizeChart ? chartFrom(values.sizeChart, values.sizes) : null,
      images: values.images,
      category: values.category || null,
      description: values.description.trim() || null,
      care: values.care.trim() || null,
      countryOfOrigin: values.countryOfOrigin,
      ...Object.fromEntries(SPEC_FIELDS.map((field) => [field, values[field].trim() || null])),
      packOf: values.packOf === "" ? null : Number(values.packOf),
      returnPolicy: values.returnPolicy || null,
      returnDays: values.returnDays === "" ? null : Number(values.returnDays),
      returnNote: values.returnNote.trim() || null,
      customisation: customisationBody(values.customisation, values.images),
      visible: values.visible,
    };
    const { status, data } = await sendJson<{ product: AdminProduct }>(
      isNew ? "/api/admin/products" : `/api/admin/products/${product.id}`,
      isNew ? "POST" : "PATCH",
      body,
    );
    if ((status === 201 || status === 200) && data.product) {
      if (isNew) {
        // Stays busy until the list opens, where it's at the top; the form empties once it's out of sight
        onAdded();
        router.push(`/v1/admin/products?added=${data.product.visible ? "visible" : "hidden"}`);
        return;
      }
      const next = valuesFrom(data.product);
      setSaved(next);
      setValues(next);
      setStockFrom(data.product.stock);
      setNotice(next.visible ? "Saved. The shop shows the change now." : "Saved. It's hidden from the shop.");
      setBusy(false);
      // Updates the page's heading, and drops the "Product added" note of a product just added
      router.replace(`/v1/admin/products/${product.id}`, { scroll: false });
      return;
    }
    setBusy(false);
    const fields = (data.fields ?? {}) as Partial<Record<Field, string>>;
    setFieldErrors(fields);
    setError(data.fields ? "Check the highlighted details." : (data.error ?? GENERIC_ERROR));
    const firstProblem = FIELDS.find((field) => fields[field]);
    // For the category, the first of its lists still to choose from; for custom print, a price still to
    // fill in; for stock, the first size without a count
    const uncounted = values.trackStock ? values.sizes.findIndex((size) => (values.stock[size] ?? "") === "") : -1;
    const unpriced = PRINT_AREAS.find((area) => values.customisation.areas[area].on && values.customisation.areas[area].price === "");
    const focusId =
      firstProblem === "category"
        ? (categoryLevels(categories, values.category).levels.find((level) => level.value === "" && level.options.length > 0)?.id ??
          "product-category")
        : firstProblem === "customisation" && values.customisation.enabled && unpriced
          ? `product-print-${unpriced}`
          : firstProblem === "stock" && uncounted >= 0
            ? stockInputId(uncounted)
            : firstProblem && `product-${firstProblem}`;
    if (focusId) document.getElementById(focusId)?.focus();
  }

  const custom = values.customisation;
  function updateCustom(patch: Partial<CustomisationDraft>) {
    update({ customisation: { ...values.customisation, ...patch } }, "customisation");
  }
  function updateArea(area: PrintArea, patch: Partial<CustomisationDraft["areas"][PrintArea]>) {
    updateCustom({ areas: { ...values.customisation.areas, [area]: { ...values.customisation.areas[area], ...patch } } });
  }
  // What the product page will offer, once every place chosen has a price
  const chosenAreas = PRINT_AREAS.filter((area) => custom.areas[area].on);
  const printPreview =
    chosenAreas.length === 0
      ? "Choose at least one place customers can print on."
      : chosenAreas.some((area) => custom.areas[area].price === "")
        ? "Enter a price for each place chosen to see what customers are offered."
        : `Customers can print on: ${chosenAreas
            .map((area) => `${PRINT_AREA_INFO[area].label} (${Number(custom.areas[area].price) > 0 ? `+${formatRupees(Number(custom.areas[area].price))}` : "free"})`)
            .join(", ")}.${custom.required ? " It's only sold printed." : ""}`;

  const describe = (field: Field, hintId?: string) =>
    [fieldErrors[field] ? `product-${field}-error` : null, hintId].filter(Boolean).join(" ") || undefined;
  const errorFor = (field: Field) =>
    fieldErrors[field] && (
      <p id={`product-${field}-error`} className={fieldErrorClass}>
        {fieldErrors[field]}
      </p>
    );

  const price = Number(values.price);
  const mrp = Number(values.mrp);
  const off = values.price && values.mrp ? percentOff(price, mrp) : 0;
  const customSizes = values.sizes.filter((size) => !SIZE_PRESETS.includes(size));
  const { known: categoryKnown, levels } = categoryLevels(categories, values.category);
  const categoryChosen = isProductCategory(categories, values.category);
  const hasReturnDays = values.returnPolicy === "return" || values.returnPolicy === "exchange";
  const returnDays = Number(values.returnDays);
  // What the product page will say, once there's enough to say it
  const returnPreview =
    values.returnPolicy === "none" || (hasReturnDays && returnDays >= 1 && returnDays <= MAX_RETURN_DAYS)
      ? returnSummary({ policy: values.returnPolicy as ReturnPolicy, days: returnDays })
      : null;

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start"
    >
      <div className="space-y-6">
        <Section icon={Tag} title="Details" headingId="product-details">
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className={labelClass} htmlFor="product-name">
                Name
              </label>
              <input
                id="product-name"
                className={inputClass}
                maxLength={120}
                value={values.name}
                aria-invalid={Boolean(fieldErrors.name)}
                aria-describedby={describe("name")}
                onChange={(event) => update({ name: event.target.value }, "name")}
              />
              {errorFor("name")}
            </div>
            <div>
              <label className={labelClass} htmlFor="product-colour">
                Colour <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <input
                id="product-colour"
                className={inputClass}
                maxLength={40}
                value={values.colour}
                aria-invalid={Boolean(fieldErrors.colour)}
                aria-describedby={describe("colour", "product-colour-hint")}
                onChange={(event) => update({ colour: event.target.value }, "colour")}
              />
              <p id="product-colour-hint" className={hintClass}>
                Shown under the name, like Maroon.
              </p>
              {errorFor("colour")}
            </div>
            <div>
              <label className={labelClass} htmlFor="product-slug">
                Slug
              </label>
              <input
                id="product-slug"
                className={inputClass}
                maxLength={120}
                autoCapitalize="none"
                spellCheck={false}
                value={values.slug}
                aria-invalid={Boolean(fieldErrors.slug)}
                aria-describedby={describe("slug", "product-slug-hint")}
                onChange={(event) => {
                  setSlugTyped(true);
                  update({ slug: event.target.value.toLowerCase() }, "slug");
                }}
              />
              <p id="product-slug-hint" className={hintClass}>
                {isNew
                  ? "Made from the name and colour. It becomes part of the product's page address."
                  : "Part of the product's page address: changing it changes the address."}
              </p>
              {errorFor("slug")}
            </div>
          </div>
        </Section>

        <Section icon={FolderTree} title="Category" headingId="product-category-heading" description="Where it's listed in the shop's menu.">
          {/* Side by side only when each list is wide enough for its longest names; stacked otherwise */}
          <div className="@container">
            <div role="group" aria-labelledby="product-category-heading" className="grid grid-cols-1 gap-5 @min-[45rem]:grid-cols-3">
              {levels.map((level) => (
                <div key={level.id}>
                  <label className={labelClass} htmlFor={level.id}>
                    {level.label}
                  </label>
                  <Select
                    id={level.id}
                    value={level.value}
                    disabled={level.options.length === 0}
                    aria-invalid={Boolean(fieldErrors.category)}
                    aria-describedby={describe("category", "product-category-hint")}
                    // A level left empty goes back to the one above; a new choice clears the levels below
                    onChange={(event) => update({ category: event.target.value || level.parent }, "category")}
                  >
                    <option value="">{level.empty}</option>
                    {level.options.map((option) => (
                      <option key={option.path} value={option.path}>
                        {option.name}
                      </option>
                    ))}
                  </Select>
                </div>
              ))}
            </div>
          </div>
          <p id="product-category-hint" className={hintClass} aria-live="polite">
            {!categoryKnown ? (
              <span className="text-destructive">
                Its category, {values.category}, isn&apos;t in the shop&apos;s menu any more. Choose another.
              </span>
            ) : categoryChosen ? (
              <>Listed under {categoryLabel(categories, values.category)}.</>
            ) : (
              "Choose a department, then its category and subcategory."
            )}
          </p>
          {errorFor("category")}
        </Section>

        <Section icon={IndianRupee} title="Price" headingId="product-pricing">
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            {(
              [
                ["price", "Price", "What the customer pays."],
                ["mrp", "MRP", "The printed price before the discount. Leave it empty when there's none."],
                [
                  "shippingFee",
                  "Shipping fee",
                  "Added once to an order with this product, however many are bought. Leave it empty for free shipping.",
                ],
              ] as const
            ).map(([field, label, hint]) => (
              <div key={field}>
                <label className={labelClass} htmlFor={`product-${field}`}>
                  {label}
                  {field !== "price" && <span className="font-normal text-muted-foreground"> (optional)</span>}
                </label>
                <div className="relative">
                  <span aria-hidden="true" className="absolute bottom-0 left-4 flex h-12 items-center text-muted-foreground">
                    ₹
                  </span>
                  <input
                    id={`product-${field}`}
                    className={`${inputClass} pl-9`}
                    inputMode="numeric"
                    value={values[field]}
                    aria-invalid={Boolean(fieldErrors[field])}
                    aria-describedby={describe(field, `product-${field}-hint`)}
                    onChange={(event) => {
                      const digits = onlyDigits(event.target.value);
                      update({ [field]: digits }, field);
                    }}
                  />
                </div>
                <p id={`product-${field}-hint`} className={hintClass}>
                  {hint}
                </p>
                {errorFor(field)}
              </div>
            ))}
          </div>
          {off > 0 && (
            <p className="mt-4 rounded-xl bg-primary/5 px-4 py-3 text-sm">
              Customers see <span className="font-bold text-destructive">{off}% off</span>, and it shows in the home
              page&apos;s &ldquo;On sale&rdquo; section.
            </p>
          )}
        </Section>

        <Section icon={Ruler} title="Sizes" headingId="product-sizes-heading" description="The sizes customers can choose from.">
          <div role="group" aria-labelledby="product-sizes-heading" aria-describedby={describe("sizes")}>
            <ul className="flex flex-wrap gap-2">
              {SIZE_PRESETS.map((size, index) => {
                const chosen = values.sizes.includes(size);
                return (
                  <li key={size}>
                    <button
                      type="button"
                      id={index === 0 ? "product-sizes" : undefined}
                      aria-pressed={chosen}
                      onClick={() => toggleSize(size)}
                      className={`${chipClass} ${chosen ? "border-primary bg-primary text-primary-foreground" : "border-primary/40 text-brand hover:bg-primary/5"}`}
                    >
                      {size}
                    </button>
                  </li>
                );
              })}
              {customSizes.map((size) => (
                <li key={size}>
                  <button
                    type="button"
                    onClick={() => toggleSize(size)}
                    aria-label={`Remove size ${size}`}
                    className={`${chipClass} flex items-center gap-1.5 border-primary bg-primary text-primary-foreground`}
                  >
                    {size}
                    <X className="size-3.5" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div className="mt-4">
            <label className={labelClass} htmlFor="product-custom-size">
              Another size
            </label>
            <div className="flex gap-2">
              <input
                id="product-custom-size"
                className={inputClass}
                maxLength={30}
                placeholder="Like 28, 2-3 Y or One Size"
                value={customSize}
                aria-invalid={Boolean(sizeError)}
                aria-describedby={sizeError ? "product-custom-size-error" : undefined}
                onChange={(event) => {
                  setCustomSize(event.target.value);
                  setSizeError(null);
                }}
                onKeyDown={addOnEnter(addCustomSize)}
              />
              <button type="button" onClick={addCustomSize} className={`${secondaryButtonClass} mt-1.5 shrink-0`}>
                <Plus className="size-4" aria-hidden="true" />
                Add
              </button>
            </div>
            {sizeError && (
              <p id="product-custom-size-error" className={fieldErrorClass}>
                {sizeError}
              </p>
            )}
          </div>
          <p className={`${hintClass} mt-4`} aria-live="polite">
            {values.sizes.length > 0 ? `Customers choose from: ${values.sizes.join(", ")}` : "No sizes chosen yet."}
          </p>
          {errorFor("sizes")}

          <div className="mt-6 border-t pt-5">
            {values.trackStock && (
              <>
                <p className={labelClass}>Pieces in stock, for each size</p>
                <p id="product-stock-hint" className={hintClass}>
                  Required for every size. Printed pieces come from the same stock: each size is the blank it&apos;s printed on. A size with
                  none left shows as sold out.
                </p>
                {values.sizes.length === 0 ? (
                  <p className={`${hintClass} mt-3`}>Choose its sizes first.</p>
                ) : (
                  <>
                    <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4" aria-describedby={describe("stock", "product-stock-hint")}>
                      {values.sizes.map((size, index) => {
                        const typed = values.stock[size] ?? "";
                        const left = Number(typed || 0);
                        const note = stockNote(left);
                        const missing = typed === "";
                        return (
                          <li key={size} className={`rounded-xl border p-3 ${missing && fieldErrors.stock ? "border-destructive" : "border-primary/30"}`}>
                            <label htmlFor={stockInputId(index)} className="text-sm font-bold">
                              {size}
                            </label>
                            <input
                              id={stockInputId(index)}
                              className={`${inputClass} h-10`}
                              inputMode="numeric"
                              required
                              value={typed}
                              aria-invalid={Boolean(fieldErrors.stock) && missing}
                              aria-describedby={fieldErrors.stock ? "product-stock-error" : undefined}
                              aria-label={`Pieces in stock in size ${size}`}
                              onChange={(event) => update({ stock: { ...values.stock, [size]: onlyDigits(event.target.value).slice(0, 5) } }, "stock")}
                            />
                            <p
                              className={`mt-1 text-xs font-bold ${missing ? "text-muted-foreground" : left <= 0 ? "text-destructive" : note ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"}`}
                            >
                              {missing ? "Enter a number, 0 if none" : (note ?? "In stock")}
                            </p>
                            {(stockFrom[size] ?? 0) < 0 && (
                              <p className="mt-0.5 text-xs text-destructive">
                                {-stockFrom[size]} more sold than were left
                              </p>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                    <p className={hintClass} aria-live="polite">
                      {values.sizes.reduce((total, size) => total + Number(values.stock[size] || 0), 0).toLocaleString("en-IN")} pieces in
                      all. Orders placed while this page is open are counted too: saving changes each size by what you change here.
                    </p>
                  </>
                )}
              </>
            )}
            <div className={`flex items-start gap-3 ${values.trackStock ? "mt-5" : ""}`}>
              <input
                id="product-trackStock"
                type="checkbox"
                className="mt-0.5 size-5 shrink-0 cursor-pointer accent-primary"
                checked={!values.trackStock}
                aria-describedby="product-trackStock-hint"
                onChange={(event) => update({ trackStock: !event.target.checked }, "trackStock")}
              />
              <div>
                <label htmlFor="product-trackStock" className="cursor-pointer font-bold">
                  No stock count needed
                </label>
                <p id="product-trackStock-hint" className={`${hintClass} mt-1`}>
                  {values.trackStock
                    ? "Tick it for pieces you can always supply, like ones made to order. Orders take from the stock when they're placed (or paid for online), and cancelled orders give it back."
                    : "Every size can always be bought, plain or printed. Untick it to enter the pieces you have of each size."}
                </p>
              </div>
            </div>
            {errorFor("stock")}
          </div>
        </Section>

        <Section
          icon={TableProperties}
          title="Size chart"
          headingId="product-size-chart-heading"
          description="Measurements for each size, shown next to the sizes on its page."
        >
          <SizeChartEditor
            sizes={values.sizes}
            draft={values.sizeChart}
            onChange={(sizeChart) => update({ sizeChart }, "sizeChart")}
            onAddSizes={(added) => {
              const fresh = added.filter((size) => !values.sizes.some((existing) => existing.toLowerCase() === size.toLowerCase()));
              update({ sizes: orderSizes([...values.sizes, ...fresh].slice(0, MAX_SIZES)) }, "sizes");
            }}
            error={fieldErrors.sizeChart}
          />
        </Section>

        <Section
          icon={Images}
          title="Photos"
          headingId="product-photos"
          description="The first photo is the one lists and the cart show."
        >
          {canUpload ? (
            <div
              onDragOver={(event) => {
                if (!draggingFiles(event)) return;
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
              }}
              onDrop={(event) => {
                if (!draggingFiles(event)) return;
                event.preventDefault();
                setDragging(false);
                void uploadPhotos([...event.dataTransfer.files]);
              }}
              className={`flex flex-col items-center rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors ${dragging ? "border-primary bg-primary/10" : "border-primary/30"}`}
            >
              <ImageUp className="size-8 text-brand" aria-hidden="true" />
              {/* Touch screens have nothing to drag from */}
              <p className="mt-2 font-bold pointer-coarse:hidden">Drop photos here</p>
              <button
                type="button"
                id="product-images"
                onClick={() => fileInput.current?.click()}
                aria-describedby={
                  ["product-upload-hint", photoError ? "product-photo-error" : null, fieldErrors.images ? "product-images-error" : null]
                    .filter(Boolean)
                    .join(" ")
                }
                className={`${secondaryButtonClass} mt-3`}
              >
                <Upload className="size-4" aria-hidden="true" />
                Choose photos
              </button>
              <p id="product-upload-hint" className={hintClass}>
                JPEG, PNG, WebP or AVIF, up to {MAX_PHOTO_MB} MB each. Up to {MAX_PHOTOS} photos.
              </p>
              <input
                ref={fileInput}
                type="file"
                accept={Object.keys(PHOTO_TYPES).join(",")}
                multiple
                hidden
                onChange={(event) => {
                  const files = [...(event.target.files ?? [])];
                  // Lets the same photo be chosen again after a failed upload
                  event.target.value = "";
                  void uploadPhotos(files);
                }}
              />
            </div>
          ) : (
            <p className="rounded-xl bg-primary/5 px-4 py-3 text-sm">
              Photo uploads aren&apos;t set up yet: add the R2 settings to .env.local. Until then, products can be saved
              without photos.
            </p>
          )}
          {uploading.length > 0 && (
            <p role="status" className={`${hintClass} mt-3`}>
              Uploading {uploading.length === 1 ? "1 photo" : `${uploading.length} photos`}… You can keep editing.
            </p>
          )}
          {photoError && (
            <p id="product-photo-error" role="alert" className={`${fieldErrorClass} whitespace-pre-line`}>
              {photoError}
            </p>
          )}
          {errorFor("images")}

          {values.images.length === 0 && uploading.length === 0 ? (
            <p className={`${hintClass} mt-4`}>No photos yet. Products without one show a drawn shirt.</p>
          ) : (
            <ul aria-label="Photos, main photo first" className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
              {values.images.map((url, index) => {
                const problem = photoProblem(url);
                // Saved as the photo's key in the bucket; shown from this environment's address
                const src = imageUrl(url);
                return (
                  <li key={url}>
                    <div className="relative aspect-3/4 overflow-hidden rounded-xl bg-primary/10">
                      {problem || !src || brokenPhotos.has(url) ? (
                        <p className="absolute inset-0 flex items-center p-3 text-center text-xs text-destructive">
                          {problem ?? "This photo couldn't be loaded. Remove it and upload it again."}
                        </p>
                      ) : (
                        <Image
                          src={src}
                          alt={`Photo ${index + 1}`}
                          fill
                          sizes="(min-width: 640px) 12rem, 45vw"
                          className="object-cover"
                          onError={() => setBrokenPhotos((broken) => new Set(broken).add(url))}
                        />
                      )}
                      {index === 0 && (
                        <span className="absolute top-2 left-2 rounded-full bg-background/90 px-2 py-0.5 text-xs font-bold text-brand">
                          Main photo
                        </span>
                      )}
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-1">
                      <button
                        type="button"
                        onClick={() => movePhoto(index, -1)}
                        disabled={index === 0}
                        aria-label={`Move photo ${index + 1} earlier`}
                        className="cursor-pointer rounded-lg p-1.5 text-brand hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-30"
                      >
                        <ChevronLeft className="size-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => update({ images: values.images.filter((image) => image !== url) }, "images")}
                        aria-label={`Remove photo ${index + 1}`}
                        className="cursor-pointer rounded-lg px-2 py-1 text-sm font-bold text-destructive hover:bg-destructive/10 focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        Remove
                      </button>
                      <button
                        type="button"
                        onClick={() => movePhoto(index, 1)}
                        disabled={index === values.images.length - 1}
                        aria-label={`Move photo ${index + 1} later`}
                        className="cursor-pointer rounded-lg p-1.5 text-brand hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-30"
                      >
                        <ChevronRight className="size-4" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                );
              })}
              {uploading.map((item) => (
                <li key={item.id}>
                  <div className="flex aspect-3/4 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-primary/30 bg-primary/5 p-3 text-center">
                    <LoaderCircle className="size-6 animate-spin text-brand" aria-hidden="true" />
                    <p className="text-xs font-bold text-brand">Uploading…</p>
                    <p className="w-full truncate text-xs text-muted-foreground">{item.name}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section icon={FileText} title="Description & care" headingId="product-about" description="What customers read about it.">
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className={labelClass} htmlFor="product-description">
                Description <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <DescriptionEditor
                id="product-description"
                maxLength={TEXT_LIMITS.description}
                placeholder={"What it is, how it's made and how it fits.\n\n## Fabric & feel\n- Soft, breathable cotton\n- **Hand block printed**"}
                value={values.description}
                invalid={Boolean(fieldErrors.description)}
                describedBy={describe("description", "product-description-hint")}
                onChange={(description) => update({ description }, "description")}
              />
              <p id="product-description-hint" className={hintClass}>
                Select words and use the buttons, or type **bold**, _italic_, ## before a subheading, and - or 1. to start a
                list. {values.description.length.toLocaleString("en-IN")} of {TEXT_LIMITS.description.toLocaleString("en-IN")}{" "}
                characters.
              </p>
              {errorFor("description")}
            </div>
            {(
              [
                ["care", "Care instructions", "Like Machine wash cold, dry in shade", true, null],
                ["countryOfOrigin", "Country of origin", "", false, "Indian law asks online shops to show where products are made."],
              ] as const
            ).map(([field, label, placeholder, optional, hint]) => (
              <div key={field}>
                <label className={labelClass} htmlFor={`product-${field}`}>
                  {label}
                  {optional && <span className="font-normal text-muted-foreground"> (optional)</span>}
                </label>
                <input
                  id={`product-${field}`}
                  className={inputClass}
                  maxLength={TEXT_LIMITS[field]}
                  placeholder={placeholder || undefined}
                  value={values[field]}
                  aria-invalid={Boolean(fieldErrors[field])}
                  aria-describedby={describe(field, hint ? `product-${field}-hint` : undefined)}
                  onChange={(event) => update({ [field]: event.target.value }, field)}
                />
                {hint && (
                  <p id={`product-${field}-hint`} className={hintClass}>
                    {hint}
                  </p>
                )}
                {errorFor(field)}
              </div>
            ))}
          </div>
        </Section>
        <Section
          icon={ClipboardList}
          title="Specifications"
          headingId="product-specs-heading"
          description="Shown as a table on the product page, with the colour from Details. Leave out any that don't apply."
        >
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            {SPEC_FIELDS.map((field) => {
              const { label, max, example, suggestions } = SPECS[field];
              return (
                <div key={field}>
                  <label className={labelClass} htmlFor={`product-${field}`}>
                    {label}
                  </label>
                  <input
                    id={`product-${field}`}
                    className={inputClass}
                    maxLength={max}
                    // Suggests the usual wordings as it's typed in; anything else can be typed too
                    list={`product-${field}-suggestions`}
                    autoComplete="off"
                    placeholder={`Like ${example}`}
                    value={values[field]}
                    aria-invalid={Boolean(fieldErrors[field])}
                    aria-describedby={describe(field)}
                    onChange={(event) => update({ [field]: event.target.value }, field)}
                  />
                  <datalist id={`product-${field}-suggestions`}>
                    {suggestions.map((suggestion) => (
                      <option key={suggestion} value={suggestion} />
                    ))}
                  </datalist>
                  {errorFor(field)}
                </div>
              );
            })}
            <div>
              <label className={labelClass} htmlFor="product-packOf">
                Pack of
              </label>
              <input
                id="product-packOf"
                className={inputClass}
                inputMode="numeric"
                placeholder="Like 1"
                value={values.packOf}
                aria-invalid={Boolean(fieldErrors.packOf)}
                aria-describedby={describe("packOf", "product-packOf-hint")}
                onChange={(event) => update({ packOf: onlyDigits(event.target.value).slice(0, String(MAX_PACK_OF).length) }, "packOf")}
              />
              <p id="product-packOf-hint" className={hintClass}>
                How many pieces come together, like 3 for a pack of 3.
              </p>
              {errorFor("packOf")}
            </div>
          </div>
        </Section>

        <Section
          icon={RotateCcw}
          title="Returns"
          headingId="product-returns-heading"
          description="Shown beside the price on the product page, with delivery and payment."
        >
          <fieldset aria-describedby={describe("returnPolicy")}>
            <legend className="sr-only">Can it be returned?</legend>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {RETURN_CHOICES.map((choice, index) => (
                <label
                  key={choice.value}
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 has-checked:border-primary has-checked:bg-primary/5 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring ${fieldErrors.returnPolicy ? "border-destructive" : "border-primary/30 hover:bg-primary/5"}`}
                >
                  <input
                    type="radio"
                    name="product-returnPolicy"
                    id={index === 0 ? "product-returnPolicy" : undefined}
                    value={choice.value}
                    checked={values.returnPolicy === choice.value}
                    onChange={() => update({ returnPolicy: choice.value }, "returnPolicy")}
                    className="mt-0.5 size-4 shrink-0 cursor-pointer accent-primary focus-visible:outline-none"
                  />
                  <span>
                    <span className="block font-bold">{choice.label}</span>
                    <span className="mt-0.5 block text-sm text-muted-foreground">{choice.hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          {errorFor("returnPolicy")}

          <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2">
            {hasReturnDays && (
              <div>
                <label className={labelClass} htmlFor="product-returnDays">
                  {values.returnPolicy === "exchange" ? "Days to exchange it" : "Days to return it"}
                </label>
                <div className="relative">
                  <input
                    id="product-returnDays"
                    className={`${inputClass} pr-16`}
                    inputMode="numeric"
                    value={values.returnDays}
                    aria-invalid={Boolean(fieldErrors.returnDays)}
                    aria-describedby={describe("returnDays", "product-returnDays-hint")}
                    onChange={(event) => update({ returnDays: onlyDigits(event.target.value).slice(0, 2) }, "returnDays")}
                  />
                  <span aria-hidden="true" className="absolute right-4 bottom-0 flex h-12 items-center text-muted-foreground">
                    days
                  </span>
                </div>
                <p id="product-returnDays-hint" className={hintClass}>
                  Counted from the day it&apos;s delivered. At most {MAX_RETURN_DAYS}.
                </p>
                {errorFor("returnDays")}
              </div>
            )}
            <div className={hasReturnDays ? undefined : "sm:col-span-2"}>
              <label className={labelClass} htmlFor="product-returnNote">
                Conditions <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <input
                id="product-returnNote"
                className={inputClass}
                maxLength={TEXT_LIMITS.returnNote}
                placeholder={values.returnPolicy === "none" ? "Like Made to order, just for you" : "Like Unworn and unwashed, with its tags on"}
                value={values.returnNote}
                aria-invalid={Boolean(fieldErrors.returnNote)}
                aria-describedby={describe("returnNote", "product-returnNote-hint")}
                onChange={(event) => update({ returnNote: event.target.value }, "returnNote")}
              />
              <p id="product-returnNote-hint" className={hintClass}>
                Shown under the policy in the product&apos;s details.
              </p>
              {errorFor("returnNote")}
            </div>
          </div>

          <p className="mt-4 rounded-xl bg-primary/5 px-4 py-3 text-sm" aria-live="polite">
            {returnPreview ? (
              <>
                Customers see <span className="font-bold">{returnPreview.title}</span>: {returnPreview.text}
              </>
            ) : values.returnPolicy === "" ? (
              "Choose how it can be returned. Products without a policy show no returns card."
            ) : (
              "Enter the number of days to see what customers are shown."
            )}
          </p>
        </Section>

        <Section
          icon={Palette}
          title="Custom print"
          headingId="product-custom-heading"
          description="Let customers upload their own design to print on it."
        >
          <div className="flex items-start gap-3">
            <input
              id="product-customisation"
              type="checkbox"
              className="mt-0.5 size-5 shrink-0 cursor-pointer accent-primary"
              checked={custom.enabled}
              aria-describedby={describe("customisation", "product-customisation-hint")}
              onChange={(event) => updateCustom({ enabled: event.target.checked })}
            />
            <div>
              <label htmlFor="product-customisation" className="cursor-pointer font-bold">
                Customers can print their own design
              </label>
              <p id="product-customisation-hint" className={`${hintClass} mt-1`}>
                They choose where it goes, upload an image on the product page, and pay the printing price on top. Signing in is
                needed to upload.
              </p>
            </div>
          </div>

          {custom.enabled ? (
            <>
              <fieldset className="mt-6">
                <legend className={labelClass}>Where it can be printed, and what each place adds</legend>
                <ul className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {PRINT_AREAS.map((area) => {
                    const option = custom.areas[area];
                    const info = PRINT_AREA_INFO[area];
                    return (
                      <li
                        key={area}
                        className={`rounded-xl border p-3 transition-colors ${option.on ? "border-primary bg-primary/5" : "border-primary/30"}`}
                      >
                        <label className="flex cursor-pointer items-center gap-3">
                          <input
                            type="checkbox"
                            className="size-4 shrink-0 cursor-pointer accent-primary"
                            checked={option.on}
                            onChange={(event) => updateArea(area, { on: event.target.checked })}
                          />
                          <PrintAreaIcon area={area} className="size-10 shrink-0 text-foreground" />
                          <span className="min-w-0">
                            <span className="block font-bold">{info.label}</span>
                            <span className="block text-sm text-muted-foreground">{info.hint}</span>
                          </span>
                        </label>
                        {option.on && (
                          <div className="mt-3 flex items-center gap-2 pl-7">
                            <label htmlFor={`product-print-${area}`} className="text-sm text-muted-foreground">
                              Adds
                            </label>
                            <div className="relative w-32">
                              <span aria-hidden="true" className="absolute inset-y-0 left-3 flex items-center text-muted-foreground">
                                ₹
                              </span>
                              <input
                                id={`product-print-${area}`}
                                className={`${inputClass} h-10 pl-7`}
                                inputMode="numeric"
                                placeholder="0"
                                value={option.price}
                                aria-invalid={Boolean(fieldErrors.customisation) && option.price === ""}
                                aria-describedby={fieldErrors.customisation ? "product-customisation-error" : undefined}
                                aria-label={`What printing on the ${info.label.toLowerCase()} adds, in rupees`}
                                onChange={(event) => updateArea(area, { price: onlyDigits(event.target.value).slice(0, 4) })}
                              />
                            </div>
                            <span className="text-sm text-muted-foreground">a piece</span>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
                <p className={hintClass}>
                  Enter ₹0 where printing is free, up to {formatRupees(MAX_PRINT_PRICE)} a place. Customers pay for each place they
                  print on.
                </p>
              </fieldset>

              {chosenAreas.length > 0 && (
                <PrintSpotEditor
                  areas={chosenAreas}
                  spots={Object.fromEntries(chosenAreas.map((area) => [area, custom.areas[area].spot]))}
                  images={values.images}
                  onChange={(area, spot) => updateArea(area, { spot })}
                />
              )}

              <div className="mt-6 space-y-4">
                {(
                  [
                    [
                      "required",
                      "Only sold with a design",
                      "Customers can't buy it plain, like a blank made for printing. Leave it off to sell it both ways.",
                    ],
                    [
                      "noReturns",
                      "Printed pieces can't be returned or replaced",
                      "Their orders say No returns, whatever Returns above says. Plain pieces keep that policy.",
                    ],
                  ] as const
                ).map(([key, label, hint]) => (
                  <div key={key} className="flex items-start gap-3">
                    <input
                      id={`product-custom-${key}`}
                      type="checkbox"
                      className="mt-0.5 size-5 shrink-0 cursor-pointer accent-primary"
                      checked={custom[key]}
                      aria-describedby={`product-custom-${key}-hint`}
                      onChange={(event) => updateCustom({ [key]: event.target.checked })}
                    />
                    <div>
                      <label htmlFor={`product-custom-${key}`} className="cursor-pointer font-bold">
                        {label}
                      </label>
                      <p id={`product-custom-${key}-hint`} className={`${hintClass} mt-1`}>
                        {hint}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-6">
                <label className={labelClass} htmlFor="product-custom-note">
                  Note to customers <span className="font-normal text-muted-foreground">(optional)</span>
                </label>
                <input
                  id="product-custom-note"
                  className={inputClass}
                  maxLength={PRINT_NOTE_MAX}
                  placeholder="Like A PNG with a clear background prints best"
                  value={custom.note}
                  aria-describedby="product-custom-note-hint"
                  onChange={(event) => updateCustom({ note: event.target.value })}
                />
                <p id="product-custom-note-hint" className={hintClass}>
                  Shown beside the upload on the product page.
                </p>
              </div>

              <p className="mt-4 rounded-xl bg-primary/5 px-4 py-3 text-sm" aria-live="polite">
                {printPreview}
              </p>
            </>
          ) : (
            PRINT_AREAS.some((area) => custom.areas[area].on) && (
              <p className="mt-4 rounded-xl bg-primary/5 px-4 py-3 text-sm">
                Turned off: customers can&apos;t add a design. The places and prices stay saved for when it&apos;s turned on again.
              </p>
            )
          )}
          {errorFor("customisation")}
        </Section>
      </div>

      {/* Stays in view beside the form; on a short screen it scrolls by itself, so Save is never out of reach */}
      <div className="lg:sticky lg:top-below-header lg:max-h-[calc(100dvh-var(--header-height,0px)-3rem)] lg:overflow-y-auto lg:overscroll-contain">
        <Section icon={Eye} title="Status" headingId="product-status">
          <div className="flex items-start gap-3">
            <input
              id="product-visible"
              type="checkbox"
              className="mt-0.5 size-5 shrink-0 cursor-pointer accent-primary"
              checked={values.visible}
              aria-describedby="product-visible-hint"
              onChange={(event) => update({ visible: event.target.checked }, "visible")}
            />
            <div>
              <label htmlFor="product-visible" className="cursor-pointer font-bold">
                Show in the shop
              </label>
              <p id="product-visible-hint" className={`${hintClass} mt-1`}>
                Hidden products stay saved, but don&apos;t show on the site and can&apos;t be added to carts.
              </p>
            </div>
          </div>
          {errorFor("visible")}

          <div className="mt-6 border-t pt-5">
            <SubmitButton
              busy={busy}
              busyLabel="Saving…"
              disabled={(!isNew && !changed) || uploading.length > 0}
              className={`${primaryButtonClass} w-full`}
            >
              {isNew ? "Add product" : "Save changes"}
            </SubmitButton>
            {error && (
              <p role="alert" className="mt-3 text-sm text-destructive">
                {error}
              </p>
            )}
            {notice && (
              <p role="status" className="mt-3 text-sm">
                {notice}
              </p>
            )}
            {uploading.length > 0 ? (
              <p className={`${hintClass} mt-3`}>You can save once the photos finish uploading.</p>
            ) : (
              !isNew && changed && !busy && <p className={`${hintClass} mt-3`}>You have changes that aren&apos;t saved.</p>
            )}
          </div>
        </Section>
      </div>
    </form>
  );
}
