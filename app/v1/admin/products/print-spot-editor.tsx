"use client";

import Image from "next/image";
import { Check, RotateCcw, Sparkles, Trash2 } from "lucide-react";
import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import PrintMockups from "@/app/components/print-mockup";
import { hintClass, labelClass, secondaryButtonClass } from "@/app/components/forms/styles";
import { DEFAULT_SPOTS, MIN_SPOT, PRINT_AREA_INFO, type PrintArea, type PrintSpot } from "@/app/lib/custom-print";
import { imageUrl } from "@/app/lib/product-view";

type Box = Omit<PrintSpot, "image">;
type Corner = "nw" | "ne" | "sw" | "se";
// What a drag on the photo is doing: moving the box, pulling one of its corners, or drawing a new one
type Drag = { mode: "move" | Corner | "draw"; startX: number; startY: number; start: Box };

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const round = (n: number) => Math.round(n * 10_000) / 10_000;
const rounded = (box: Box): Box => ({ x: round(box.x), y: round(box.y), w: round(box.w), h: round(box.h) });

// The box after a drag of dx and dy (fractions of the photo), kept inside the photo and no smaller than MIN_SPOT
function dragged({ mode, startX, startY, start }: Drag, dx: number, dy: number): Box | null {
  if (mode === "move") return { ...start, x: clamp(start.x + dx, 0, 1 - start.w), y: clamp(start.y + dy, 0, 1 - start.h) };
  if (mode === "draw") {
    const x = clamp(Math.min(startX, startX + dx), 0, 1);
    const y = clamp(Math.min(startY, startY + dy), 0, 1);
    const w = clamp(Math.max(startX, startX + dx), 0, 1) - x;
    const h = clamp(Math.max(startY, startY + dy), 0, 1) - y;
    return w >= MIN_SPOT && h >= MIN_SPOT ? { x, y, w, h } : null;
  }
  let left = start.x;
  let top = start.y;
  let right = start.x + start.w;
  let bottom = start.y + start.h;
  if (mode.includes("w")) left = clamp(left + dx, 0, right - MIN_SPOT);
  else right = clamp(right + dx, left + MIN_SPOT, 1);
  if (mode.includes("n")) top = clamp(top + dy, 0, bottom - MIN_SPOT);
  else bottom = clamp(bottom + dy, top + MIN_SPOT, 1);
  return { x: left, y: top, w: right - left, h: bottom - top };
}

// A design to try the boxes with, drawn here: a round badge on a clear background, like many logos
function sampleDesign() {
  const canvas = document.createElement("canvas");
  canvas.width = 600;
  canvas.height = 600;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#c2410c";
  context.beginPath();
  context.arc(300, 300, 290, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = "#ffffff";
  context.lineWidth = 14;
  context.beginPath();
  context.arc(300, 300, 250, 0, Math.PI * 2);
  context.stroke();
  context.fillStyle = "#ffffff";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = "bold 92px system-ui, sans-serif";
  context.fillText("YOUR", 300, 250);
  context.fillText("DESIGN", 300, 355);
  return canvas.toDataURL("image/png");
}

const cornerClass: Record<Corner, string> = {
  nw: "-top-2 -left-2 cursor-nwse-resize",
  ne: "-top-2 -right-2 cursor-nesw-resize",
  sw: "-bottom-2 -left-2 cursor-nesw-resize",
  se: "-right-2 -bottom-2 cursor-nwse-resize",
};

// Where each place customers can print on is on the product's photos, so the shop shows customers
// their design on the product. Each place is a box on one photo: drag it to move it, pull a corner to
// resize it, or drag across the photo to draw a new one. Arrow keys move a chosen box; with Shift
// they resize it.
export default function PrintSpotEditor({
  areas,
  spots,
  images,
  onChange,
}: {
  // The places chosen, in order
  areas: PrintArea[];
  spots: Partial<Record<PrintArea, PrintSpot | null>>;
  // The product's photos, as keys
  images: string[];
  onChange: (area: PrintArea, spot: PrintSpot | null) => void;
}) {
  const [chosenArea, setChosenArea] = useState<PrintArea | null>(null);
  const area = chosenArea && areas.includes(chosenArea) ? chosenArea : areas[0];
  // A place marked on a photo that was since removed isn't marked
  const spotOf = (place: PrintArea) => {
    const spot = spots[place];
    return spot && images.includes(spot.image) ? spot : null;
  };
  const spot = spotOf(area);
  // Read by the pointer handlers as soon as it's set, before the next render
  const drag = useRef<Drag | null>(null);
  const [live, setLive] = useState<Box | null>(null);
  const [sample, setSample] = useState<string | null>(null);
  const photoRef = useRef<HTMLDivElement>(null);

  if (images.length === 0) {
    return <p className={`${hintClass} mt-2`}>Add photos above to mark where each place is on them.</p>;
  }

  const info = PRINT_AREA_INFO[area];
  const box = live ?? spot;
  // Other places marked on the same photo, shown faintly for reference
  const others = areas.flatMap((place) => {
    const other = spotOf(place);
    return place !== area && other && spot && other.image === spot.image ? [{ place, other }] : [];
  });

  function pointAt(event: PointerEvent) {
    const rect = photoRef.current!.getBoundingClientRect();
    return { x: clamp((event.clientX - rect.left) / rect.width, 0, 1), y: clamp((event.clientY - rect.top) / rect.height, 0, 1) };
  }
  function startDrag(event: PointerEvent, mode: Drag["mode"]) {
    if (!spot || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    photoRef.current!.setPointerCapture(event.pointerId);
    const { x, y } = pointAt(event);
    drag.current = { mode, startX: x, startY: y, start: { x: spot.x, y: spot.y, w: spot.w, h: spot.h } };
  }
  // The box where the pointer is now, or null when it's not a whole one (a new box too small to see)
  function boxAt(event: PointerEvent) {
    const { x, y } = pointAt(event);
    return drag.current && dragged(drag.current, x - drag.current.startX, y - drag.current.startY);
  }
  function moveDrag(event: PointerEvent) {
    const next = boxAt(event);
    if (next) setLive(next);
  }
  // Kept where the pointer was let go, so the last move counts even before it was drawn
  function endDrag(event: PointerEvent) {
    const next = boxAt(event);
    if (next && spot) onChange(area, { image: spot.image, ...rounded(next) });
    cancelDrag();
  }
  function cancelDrag() {
    drag.current = null;
    setLive(null);
  }
  function onKeyDown(event: KeyboardEvent) {
    if (!spot) return;
    const step = 0.005;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    const start = { x: spot.x, y: spot.y, w: spot.w, h: spot.h };
    const next = dragged({ mode: event.shiftKey ? "se" : "move", startX: 0, startY: 0, start }, move[0], move[1]);
    if (next) onChange(area, { image: spot.image, ...rounded(next) });
  }
  function choosePhoto(image: string) {
    onChange(area, { image, ...(spot ? { x: spot.x, y: spot.y, w: spot.w, h: spot.h } : DEFAULT_SPOTS[area]) });
  }

  const photoSrc = spot ? imageUrl(spot.image) : null;
  return (
    <fieldset className="mt-6">
      <legend className={labelClass}>
        Where each place is on the photos <span className="font-normal text-muted-foreground">(for previews)</span>
      </legend>
      <p className={hintClass}>
        Mark each place on a photo, and customers see their design on the product before they buy. Places left unmarked show no preview.
      </p>

      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Place to mark">
        {areas.map((place) => (
          <button
            key={place}
            type="button"
            aria-pressed={place === area}
            onClick={() => setChosenArea(place)}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-bold focus-visible:outline-2 focus-visible:outline-ring ${
              place === area ? "border-primary bg-primary text-primary-foreground" : "border-primary/40 text-brand hover:border-primary"
            }`}
          >
            {spotOf(place) && <Check className="size-3.5" aria-hidden="true" />}
            {PRINT_AREA_INFO[place].label}
            <span className="sr-only">{spotOf(place) ? ", marked" : ", not marked"}</span>
          </button>
        ))}
      </div>

      <p className="mt-4 text-sm font-bold">The photo the {info.label.toLowerCase()} is on</p>
      <ul className="mt-2 flex flex-wrap gap-2">
        {images.map((image, index) => {
          const src = imageUrl(image);
          const chosen = spot?.image === image;
          return (
            <li key={image}>
              <button
                type="button"
                aria-pressed={chosen}
                aria-label={`Photo ${index + 1}`}
                onClick={() => choosePhoto(image)}
                className={`relative block h-16 w-12 cursor-pointer overflow-hidden rounded-lg border-2 bg-primary/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
                  chosen ? "border-primary" : "border-transparent hover:border-primary/40"
                }`}
              >
                {src && <Image src={src} alt="" fill sizes="48px" className="object-cover" />}
              </button>
            </li>
          );
        })}
      </ul>

      {spot && photoSrc ? (
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <div
              ref={photoRef}
              className="relative cursor-crosshair touch-none overflow-hidden rounded-xl border select-none"
              onPointerDown={(event) => startDrag(event, "draw")}
              onPointerMove={moveDrag}
              onPointerUp={endDrag}
              onPointerCancel={cancelDrag}
            >
              <Image
                src={photoSrc}
                alt={`The photo the ${info.label.toLowerCase()} is marked on`}
                width={1080}
                height={1440}
                sizes="(min-width: 640px) 20rem, 90vw"
                draggable={false}
                className="pointer-events-none block h-auto w-full"
              />
              {others.map(({ place, other }) => (
                <div
                  key={place}
                  aria-hidden="true"
                  className="pointer-events-none absolute border border-dashed border-white/80 bg-black/10 shadow-[0_0_0_1px_rgb(0_0_0/0.35)]"
                  style={{ left: `${other.x * 100}%`, top: `${other.y * 100}%`, width: `${other.w * 100}%`, height: `${other.h * 100}%` }}
                >
                  <span className="absolute top-0.5 left-1 max-w-[calc(100%-0.5rem)] truncate text-[10px] font-bold text-white [text-shadow:0_0_2px_black]">
                    {PRINT_AREA_INFO[place].label}
                  </span>
                </div>
              ))}
              {box && (
                <div
                  role="group"
                  tabIndex={0}
                  aria-label={`The ${info.label.toLowerCase()}: drag to move it, pull a corner to resize it. Arrow keys move it; Shift with arrow keys resizes it.`}
                  onPointerDown={(event) => startDrag(event, "move")}
                  onKeyDown={onKeyDown}
                  className="absolute cursor-move border-2 border-primary bg-primary/20 shadow-[0_0_0_1px_rgb(255_255_255/0.8)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }}
                >
                  {(Object.keys(cornerClass) as Corner[]).map((corner) => (
                    <span
                      key={corner}
                      aria-hidden="true"
                      onPointerDown={(event) => startDrag(event, corner)}
                      className={`absolute size-4 rounded-full border-2 border-white bg-primary shadow ${cornerClass[corner]}`}
                    />
                  ))}
                </div>
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                className={`${secondaryButtonClass} h-9 px-3 text-sm`}
                onClick={() => onChange(area, { image: spot.image, ...DEFAULT_SPOTS[area] })}
              >
                <RotateCcw className="size-4" aria-hidden="true" />
                Reset box
              </button>
              <button type="button" className={`${secondaryButtonClass} h-9 px-3 text-sm`} onClick={() => onChange(area, null)}>
                <Trash2 className="size-4" aria-hidden="true" />
                Don&apos;t preview it
              </button>
            </div>
            <p className={hintClass}>
              Fit the box to where the {info.label.toLowerCase()} print goes on the garment. Designs are drawn as large as fit
              {area === "front" || area === "back" ? ", at the top of the box" : ", in its middle"}.
            </p>
          </div>

          <div>
            {sample ? (
              <>
                <PrintMockups prints={[{ area, src: sample, spot }]} />
                <p className={hintClass}>A sample design, drawn as customers will see theirs.</p>
              </>
            ) : (
              <button type="button" className={`${secondaryButtonClass} h-10 px-4 text-sm`} onClick={() => setSample(sampleDesign())}>
                <Sparkles className="size-4" aria-hidden="true" />
                Try it with a sample design
              </button>
            )}
          </div>
        </div>
      ) : (
        <p className={`${hintClass} mt-3`}>Not marked. Choose the photo it&apos;s on to mark it.</p>
      )}
    </fieldset>
  );
}
