"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CircleAlert, CircleCheck, ImageUp, Info, LoaderCircle, LogIn, Palette, RefreshCw, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import PrintAreaIcon from "@/app/components/print-area-icon";
import PrintMockups, { type MockupPrint } from "@/app/components/print-mockup";
import { labelClass } from "@/app/components/forms/styles";
import { GENERIC_ERROR, sendJson } from "@/app/lib/api-client";
import { formatRupees } from "@/app/lib/cart-rules";
import {
  DESIGN_NOTE_MAX,
  DESIGN_TYPES,
  designFileProblem,
  designPixelsProblem,
  MAX_DESIGN_MB,
  PRINT_AREA_INFO,
  printsSharp,
  type Customisation,
  type PrintArea,
} from "@/app/lib/custom-print";
import { loginPathFor } from "@/app/lib/return-path";

// A design's image for one place, from choosing the file to its upload finishing. preview is the
// file itself, shown from the device, so it appears at once.
type Slot =
  | { status: "uploading"; name: string; preview: string; width: number; height: number; progress: number; cancel: () => void }
  | { status: "ready"; name: string; preview: string; width: number; height: number; key: string }
  | { status: "failed"; name: string; error: string };

type Problems = { areas?: string; agreed?: string } & Partial<Record<PrintArea, string>>;

// The image's size in pixels, read by the browser, to warn before uploading. The shop reads it
// again from the uploaded file.
function pixelsOf(url: string) {
  return new Promise<{ width: number; height: number }>((resolve, reject) => {
    const image = new window.Image();
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = () => reject(new Error("This image couldn't be opened. Try saving it as a PNG or JPEG."));
    image.src = url;
  });
}

// Sends the file to the upload link, reporting progress. Resolves once R2 has it.
function put(url: string, file: File, onProgress: (fraction: number) => void, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", url);
    request.setRequestHeader("Content-Type", file.type);
    request.upload.onprogress = (event) => event.lengthComputable && onProgress(event.loaded / event.total);
    request.onload = () => (request.status >= 200 && request.status < 300 ? resolve() : reject(new Error("The upload was refused. Try again.")));
    request.onerror = () => reject(new Error("The upload stopped. Check your connection and try again."));
    request.onabort = () => reject(new DOMException("Cancelled", "AbortError"));
    signal.addEventListener("abort", () => request.abort());
    request.send(file);
  });
}

// Everything about the design being made for a product: whether the customer wants one, where it
// goes, the images, their note and their agreement to the terms. Kept by the add-to-bag form,
// which sends design() with the item.
export function useDesign(productId: string, customisation: Customisation | null) {
  const [wanted, setWanted] = useState(customisation?.required ?? false);
  // A product printed in one place only has that place chosen already
  const [areas, setAreas] = useState<PrintArea[]>(customisation?.areas.length === 1 ? [customisation.areas[0].area] : []);
  const [slots, setSlots] = useState<Partial<Record<PrintArea, Slot>>>({});
  const [note, setNote] = useState("");
  const [agreed, setAgreed] = useState(false);
  // null until known
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [problems, setProblems] = useState<Problems>({});
  const previews = useRef(new Set<string>());

  // Whether the customer can upload: only signed in, so every design belongs to an account
  useEffect(() => {
    if (!customisation) return;
    const controller = new AbortController();
    fetch("/api/auth/me", { signal: controller.signal, cache: "no-store" })
      .then((response) => setSignedIn(response.status !== 401))
      // Unknown: the upload says so if it needs signing in
      .catch(() => !controller.signal.aborted && setSignedIn(true));
    return () => controller.abort();
  }, [customisation]);

  // The device's copies of the images are let go when the page is left
  useEffect(() => {
    const urls = previews.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const offered = customisation?.areas ?? [];
  const chosen = offered.filter((option) => areas.includes(option.area));
  const extra = wanted ? chosen.reduce((total, option) => total + option.price, 0) : 0;

  function forget(slot: Slot | undefined) {
    if (!slot || slot.status === "failed") return;
    if (slot.status === "uploading") slot.cancel();
    URL.revokeObjectURL(slot.preview);
    previews.current.delete(slot.preview);
  }

  const setSlot = useCallback((area: PrintArea, slot: Slot | undefined) => setSlots((current) => ({ ...current, [area]: slot })), []);

  function toggleArea(area: PrintArea, on: boolean) {
    setAreas((current) => (on ? [...current, area] : current.filter((other) => other !== area)));
    setProblems((current) => ({ ...current, areas: undefined, [area]: undefined }));
  }

  async function upload(area: PrintArea, file: File) {
    forget(slots[area]);
    setProblems((current) => ({ ...current, [area]: undefined }));
    const fail = (error: string) => setSlot(area, { status: "failed", name: file.name, error });
    // Phones often give iPhone photos as HEIC, which printers can't take
    const typeProblem = designFileProblem(file.type, file.size);
    if (typeProblem) return fail(file.type === "image/heic" || file.type === "image/heif" ? `${typeProblem}. On an iPhone, share the photo as a JPEG.` : typeProblem);

    const preview = URL.createObjectURL(file);
    previews.current.add(preview);
    let pixels: { width: number; height: number };
    try {
      pixels = await pixelsOf(preview);
    } catch (error) {
      URL.revokeObjectURL(preview);
      return fail((error as Error).message);
    }
    const pixelsProblem = designPixelsProblem(pixels.width, pixels.height);
    if (pixelsProblem) {
      URL.revokeObjectURL(preview);
      return fail(pixelsProblem);
    }

    const controller = new AbortController();
    const uploading = { status: "uploading" as const, name: file.name, preview, ...pixels, progress: 0, cancel: () => controller.abort() };
    setSlot(area, uploading);
    const { status, data } = await sendJson<{ uploadUrl: string; key: string }>(
      "/api/designs/uploads",
      "POST",
      { productId, area, type: file.type, bytes: file.size },
      controller.signal,
    );
    if (controller.signal.aborted) return;
    if (status === 401) {
      setSignedIn(false);
      setSlot(area, undefined);
      return;
    }
    if (status !== 200 || !data.uploadUrl || !data.key) return fail(data.error ?? GENERIC_ERROR);
    try {
      await put(data.uploadUrl, file, (fraction) => setSlot(area, { ...uploading, progress: fraction }), controller.signal);
    } catch (error) {
      if ((error as Error).name === "AbortError") return;
      return fail((error as Error).message);
    }
    setSlot(area, { status: "ready", name: file.name, preview, ...pixels, key: data.key });
  }

  function remove(area: PrintArea) {
    forget(slots[area]);
    setSlot(area, undefined);
  }

  // Checks the design is ready to add, marking what isn't. Returns what to send, or null.
  function design() {
    if (!wanted) return { ok: true as const, design: null };
    const found: Problems = {};
    if (chosen.length === 0) found.areas = "Choose where your design goes";
    for (const { area } of chosen) {
      const slot = slots[area];
      if (!slot || slot.status === "failed") found[area] = `Upload your design for the ${PRINT_AREA_INFO[area].label.toLowerCase()}`;
      else if (slot.status === "uploading") found[area] = "Wait for this upload to finish";
    }
    if (!agreed) found.agreed = "Confirm you can print this design";
    setProblems(found);
    if (Object.keys(found).length > 0) return { ok: false as const, problems: found };
    return {
      ok: true as const,
      design: {
        prints: chosen.map(({ area }) => ({ area, key: (slots[area] as Extract<Slot, { status: "ready" }>).key, name: slots[area]!.name })),
        note,
      },
    };
  }

  // A problem the shop found with one image after it was uploaded: it has to be uploaded again
  function rejectImage(area: PrintArea, error: string) {
    forget(slots[area]);
    setSlot(area, { status: "failed", name: slots[area]?.name ?? "", error });
  }

  const busy = wanted && chosen.some(({ area }) => slots[area]?.status === "uploading");

  return {
    customisation,
    wanted,
    setWanted: (on: boolean) => {
      setWanted(on);
      setProblems({});
    },
    chosen,
    toggleArea,
    slots,
    upload,
    remove,
    note,
    setNote,
    agreed,
    setAgreed: (on: boolean) => {
      setAgreed(on);
      setProblems((current) => ({ ...current, agreed: undefined }));
    },
    signedIn,
    problems,
    extra,
    busy,
    design,
    rejectImage,
    signedOut: () => setSignedIn(false),
  };
}

export type DesignState = ReturnType<typeof useDesign>;

// What printing costs at the least: "From +₹199", or where it's free
function printingFrom(customisation: Customisation) {
  const free = customisation.areas.filter((option) => option.price === 0);
  if (free.length === 0) return `From +${formatRupees(Math.min(...customisation.areas.map((option) => option.price)))}`;
  if (free.length === customisation.areas.length) return "Printing is free";
  return free.length === 1 ? `Free on the ${PRINT_AREA_INFO[free[0].area].label.toLowerCase()}` : "Free in some places";
}

const optionCardClass =
  "flex cursor-pointer items-center gap-3 rounded-xl border p-3 transition-colors has-checked:border-primary has-checked:bg-primary/5 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring";

// The "Make it yours" part of the product page: plain or with the customer's design, where it goes,
// the images and a note
export default function DesignPanel({ state, price, id }: { state: DesignState; price: number; id: string }) {
  const pathname = usePathname();
  const { customisation, wanted, problems } = state;
  if (!customisation) return null;

  return (
    <section aria-labelledby={`${id}-design-heading`} className="mt-6 rounded-2xl border border-primary/30 bg-primary/3 p-4 sm:p-5">
      <h2 id={`${id}-design-heading`} className="flex items-center gap-2 text-base font-bold text-brand">
        <Palette className="size-5" aria-hidden="true" />
        {customisation.required ? "Printed with your design" : "Make it yours"}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {customisation.required
          ? "Upload your own image, and we print it for you."
          : "Get it plain, or printed with your own image."}
      </p>

      {!customisation.required && (
        <fieldset className="mt-4">
          <legend className="sr-only">Plain or printed</legend>
          <div className="grid grid-cols-2 gap-2">
            {[
              { value: false, label: "Plain", text: "As shown" },
              { value: true, label: "With my design", text: printingFrom(customisation) },
            ].map((choice) => (
              <label key={choice.label} className={`${optionCardClass} border-primary/40`}>
                <input
                  type="radio"
                  name={`${id}-design-wanted`}
                  checked={wanted === choice.value}
                  onChange={() => state.setWanted(choice.value)}
                  className="sr-only"
                />
                <span>
                  <span className="block font-bold text-foreground">{choice.label}</span>
                  <span className="block text-sm text-muted-foreground">{choice.text}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {wanted &&
        (state.signedIn === false ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4">
            <p className="text-sm text-foreground">Sign in to upload your design. Anything in your bag stays there.</p>
            <Link
              href={loginPathFor(pathname)}
              className="flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <LogIn className="size-4" aria-hidden="true" />
              Sign in
            </Link>
          </div>
        ) : (
          <DesignFields state={state} price={price} id={id} />
        ))}
      {wanted && Object.keys(problems).length > 0 && (
        <p role="alert" className="sr-only">
          Your design isn&apos;t ready yet. Check the highlighted parts.
        </p>
      )}
    </section>
  );
}

function DesignFields({ state, price, id }: { state: DesignState; price: number; id: string }) {
  const { customisation, chosen, problems } = state;
  const areasErrorId = `${id}-areas-error`;

  // An image dropped beside a drop area would otherwise open in the tab, losing the page
  useEffect(() => {
    const keepFile = (event: globalThis.DragEvent) => {
      if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
    };
    window.addEventListener("dragover", keepFile);
    window.addEventListener("drop", keepFile);
    return () => {
      window.removeEventListener("dragover", keepFile);
      window.removeEventListener("drop", keepFile);
    };
  }, []);

  if (!customisation) return null;

  return (
    <>
      <fieldset className="mt-5" aria-describedby={problems.areas ? areasErrorId : undefined}>
        <legend className={labelClass}>Where should it go?</legend>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {customisation.areas.map((option, index) => {
            const info = PRINT_AREA_INFO[option.area];
            return (
              <label
                key={option.area}
                className={`${optionCardClass} ${problems.areas ? "border-destructive" : "border-primary/40 hover:border-primary"}`}
              >
                <input
                  type="checkbox"
                  id={index === 0 ? `${id}-first-area` : undefined}
                  checked={chosen.some(({ area }) => area === option.area)}
                  onChange={(event) => state.toggleArea(option.area, event.target.checked)}
                  className="size-4 shrink-0 cursor-pointer accent-primary"
                />
                <PrintAreaIcon area={option.area} className="size-9 shrink-0 text-foreground" />
                <span className="min-w-0 flex-1">
                  <span className="block font-bold text-foreground">{info.label}</span>
                  <span className="block text-xs text-muted-foreground">{info.hint}</span>
                </span>
                <span className="shrink-0 text-sm font-bold text-foreground">
                  {option.price > 0 ? `+${formatRupees(option.price)}` : "Free"}
                </span>
              </label>
            );
          })}
        </div>
        {problems.areas && (
          <p id={areasErrorId} className="mt-2 text-sm text-destructive">
            {problems.areas}
          </p>
        )}
      </fieldset>

      {chosen.length > 0 && (
        <div className="mt-5 space-y-3">
          {chosen.map(({ area }) => (
            <UploadSlot key={area} area={area} state={state} id={id} />
          ))}
        </div>
      )}

      <DesignPreview state={state} />

      {customisation.note && (
        <p className="mt-4 flex gap-2 rounded-xl bg-card px-3 py-2.5 text-sm text-foreground">
          <Info className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
          {customisation.note}
        </p>
      )}

      <div className="mt-5">
        <label htmlFor={`${id}-design-note`} className={labelClass}>
          Anything we should know? <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        <textarea
          id={`${id}-design-note`}
          rows={2}
          maxLength={DESIGN_NOTE_MAX}
          value={state.note}
          onChange={(event) => state.setNote(event.target.value)}
          placeholder="Like Centre it, about 25 cm wide"
          className="mt-1.5 w-full resize-y rounded-xl border border-primary/50 bg-transparent px-4 py-3 text-base text-foreground placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-ring/60 focus:outline-none"
        />
      </div>

      <div className="mt-4">
        <label className="flex cursor-pointer items-start gap-3 text-sm text-foreground">
          <input
            type="checkbox"
            id={`${id}-design-agreed`}
            checked={state.agreed}
            onChange={(event) => state.setAgreed(event.target.checked)}
            aria-invalid={Boolean(problems.agreed)}
            aria-describedby={problems.agreed ? `${id}-agreed-error` : undefined}
            className="mt-0.5 size-4 shrink-0 cursor-pointer accent-primary"
          />
          <span>
            This design is mine, or I have permission to print it, and I agree to the{" "}
            <Link href="/policies/terms#custom" target="_blank" className="font-bold text-brand underline underline-offset-4">
              custom print terms
            </Link>
            .
          </span>
        </label>
        {problems.agreed && (
          <p id={`${id}-agreed-error`} className="mt-1.5 pl-7 text-sm text-destructive">
            {problems.agreed}
          </p>
        )}
      </div>

      {chosen.length > 0 && (
        <dl className="mt-5 space-y-1 border-t pt-4 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground">Piece</dt>
            <dd className="text-foreground">{formatRupees(price)}</dd>
          </div>
          {chosen.map((option) => (
            <div key={option.area} className="flex justify-between gap-4">
              <dt className="text-muted-foreground">{PRINT_AREA_INFO[option.area].label} print</dt>
              <dd className="text-foreground">{option.price > 0 ? `+${formatRupees(option.price)}` : "Free"}</dd>
            </div>
          ))}
          <div className="flex justify-between gap-4 pt-1 text-base font-bold">
            <dt>Each</dt>
            <dd>{formatRupees(price + state.extra)}</dd>
          </div>
        </dl>
      )}

      {customisation.noReturns && (
        <p className="mt-3 text-xs text-muted-foreground">
          Printed pieces are made for you, so they can&apos;t be returned or replaced. If one arrives damaged or misprinted,{" "}
          <Link href="/policies/contact" className="underline underline-offset-2 hover:text-brand">
            contact us
          </Link>
          .
        </p>
      )}
    </>
  );
}

const checkerboard = {
  backgroundImage: "repeating-conic-gradient(rgb(128 128 128 / 0.16) 0 25%, transparent 0 50%)",
  backgroundSize: "14px 14px",
};

// One place's image: a drop area until one is chosen, then its upload and how well it will print
// The designs chosen so far on the product's photos, for the places the shop marked on one
function DesignPreview({ state }: { state: DesignState }) {
  const withImage = state.chosen.filter(({ area }) => {
    const slot = state.slots[area];
    return slot && slot.status !== "failed";
  });
  const prints: MockupPrint[] = withImage.flatMap(({ area, spot }) => {
    const slot = state.slots[area];
    return spot && slot && slot.status !== "failed" ? [{ area, src: slot.preview, spot }] : [];
  });
  if (prints.length === 0) return null;
  const unmarked = withImage.filter(({ spot }) => !spot).map(({ area }) => PRINT_AREA_INFO[area].label.toLowerCase());
  return (
    <section className="mt-5" aria-label="How it will look">
      <p className={labelClass}>How it&apos;ll look</p>
      <PrintMockups prints={prints} className="mt-2" />
      <p className="mt-2 text-xs text-muted-foreground">
        A preview on our photo: the printed piece&apos;s colours and placement can differ slightly.
        {unmarked.length > 0 && ` The ${unmarked.join(" and ")} isn't shown here.`}
      </p>
    </section>
  );
}

function UploadSlot({ area, state, id }: { area: PrintArea; state: DesignState; id: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const slot = state.slots[area];
  const problem = state.problems[area];
  const info = PRINT_AREA_INFO[area];
  const inputId = `${id}-upload-${area}`;
  const errorId = `${inputId}-error`;
  const failed = slot?.status === "failed" ? slot.error : null;

  function choose(files: FileList | null) {
    const file = files?.[0];
    if (file) void state.upload(area, file);
    if (input.current) input.current.value = "";
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    choose(event.dataTransfer.files);
  }

  const fileInput = (
    <input
      ref={input}
      id={inputId}
      type="file"
      accept={Object.keys(DESIGN_TYPES).join(",")}
      className="sr-only"
      aria-invalid={Boolean(problem || failed)}
      aria-describedby={problem || failed ? errorId : undefined}
      onChange={(event) => choose(event.target.files)}
    />
  );

  if (!slot || slot.status === "failed") {
    return (
      <div>
        <p className="mb-1.5 text-sm font-bold text-foreground">{info.label}</p>
        <label
          htmlFor={inputId}
          onDragOver={(event) => {
            if (!event.dataTransfer.types.includes("Files")) return;
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={`flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring ${
            dragging ? "border-primary bg-primary/10" : problem || failed ? "border-destructive/60 bg-card" : "border-primary/40 bg-card hover:border-primary"
          }`}
        >
          {fileInput}
          <ImageUp className="size-7 text-brand" aria-hidden="true" />
          <span className="font-bold text-foreground">
            Drop your image here, or <span className="text-brand underline underline-offset-4">choose a file</span>
          </span>
          <span className="text-xs text-muted-foreground">
            PNG, JPEG or WebP, up to {MAX_DESIGN_MB} MB. At least {info.sharpPixels.toLocaleString("en-IN")} pixels across prints sharp.
          </span>
        </label>
        {(failed || problem) && (
          <p id={errorId} className="mt-1.5 flex gap-1.5 text-sm text-destructive">
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {failed ?? problem}
          </p>
        )}
      </div>
    );
  }

  const sharp = printsSharp(area, slot.width, slot.height);
  return (
    <div>
      <p className="mb-1.5 text-sm font-bold text-foreground">{info.label}</p>
      <div className={`flex gap-3 rounded-xl border bg-card p-3 ${problem ? "border-destructive" : ""}`}>
        <div className="relative size-20 shrink-0 overflow-hidden rounded-lg border" style={checkerboard}>
          {/* The image from the device itself, which next/image can't show */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={slot.preview} alt={`Your design for the ${info.label.toLowerCase()}`} className="size-full object-contain" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-foreground" title={slot.name}>
            {slot.name}
          </p>
          <p className="text-xs text-muted-foreground">
            {slot.width.toLocaleString("en-IN")} × {slot.height.toLocaleString("en-IN")} pixels
          </p>
          {slot.status === "uploading" ? (
            <div className="mt-2">
              <div
                role="progressbar"
                aria-label={`Uploading your design for the ${info.label.toLowerCase()}`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(slot.progress * 100)}
                className="h-1.5 overflow-hidden rounded-full bg-primary/15"
              >
                <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${Math.max(4, slot.progress * 100)}%` }} />
              </div>
              <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                Uploading… {Math.round(slot.progress * 100)}%
              </p>
            </div>
          ) : sharp ? (
            <p className="mt-1.5 flex items-center gap-1.5 text-xs font-bold text-green-700 dark:text-green-400">
              <CircleCheck className="size-4 shrink-0" aria-hidden="true" />
              Uploaded. It will print sharp.
            </p>
          ) : (
            <p className="mt-1.5 flex gap-1.5 text-xs font-bold text-amber-700 dark:text-amber-400">
              <CircleAlert className="mt-px size-4 shrink-0" aria-hidden="true" />
              Uploaded, but it may print blurry. One at least {info.sharpPixels.toLocaleString("en-IN")} pixels across prints sharp.
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            {slot.status === "uploading" ? (
              <button type="button" onClick={() => state.remove(area)} className="flex cursor-pointer items-center gap-1 text-sm font-bold text-brand hover:underline">
                <X className="size-4" aria-hidden="true" />
                Cancel
              </button>
            ) : (
              <>
                <label htmlFor={inputId} className="flex cursor-pointer items-center gap-1 text-sm font-bold text-brand hover:underline has-focus-visible:outline-2 has-focus-visible:outline-ring">
                  {fileInput}
                  <RefreshCw className="size-4" aria-hidden="true" />
                  Replace
                </label>
                <button type="button" onClick={() => state.remove(area)} className="flex cursor-pointer items-center gap-1 text-sm font-bold text-brand hover:underline">
                  <Trash2 className="size-4" aria-hidden="true" />
                  Remove
                </button>
              </>
            )}
          </div>
        </div>
      </div>
      {problem && (
        <p id={errorId} className="mt-1.5 text-sm text-destructive">
          {problem}
        </p>
      )}
    </div>
  );
}
