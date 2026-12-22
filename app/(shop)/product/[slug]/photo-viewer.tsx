"use client";

import Image from "next/image";
import { ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

// How far in the photo can go, how far one click or double-tap goes, and how much each press of
// the zoom buttons (or + and -) changes it
const MAX_ZOOM = 4;
const TAP_ZOOM = 2.5;
const ZOOM_STEP = 1.5;
// A finger or the mouse moving less than this is a tap, not a drag
const TAP_SLOP_PX = 8;
// How far a finger must travel across an unzoomed photo to go to the next one
const SWIPE_PX = 50;
const DOUBLE_TAP_MS = 300;

// The photo is moved by `x` and `y` (in pixels, from where it sits unzoomed) and then enlarged
// `scale` times around its centre
type View = { scale: number; x: number; y: number };
const FITTED: View = { scale: 1, x: 0, y: 0 };

// A point measured from the middle of the photo's area, in pixels
type Point = { x: number; y: number };

type Gesture =
  | { kind: "drag"; start: Point; from: View; moved: boolean }
  | { kind: "pinch"; distance: number; middle: Point; from: View };

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const middle = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

// Enlarges the view to `scale`, keeping the spot under `at` where it is, as fingers and the mouse expect
function zoomAround(view: View, scale: number, at: Point): View {
  const next = clamp(scale, 1, MAX_ZOOM);
  const grow = next / view.scale;
  return { scale: next, x: at.x - (at.x - view.x) * grow, y: at.y - (at.y - view.y) * grow };
}

// The photo's matching size for these sizes, also used by the gallery, so the copy it already
// loaded shows at once while the sharper one loads
const GALLERY_SIZES = "(min-width: 80rem) 40rem, (min-width: 48rem) 50vw, 100vw";

const toolButtonClass =
  "flex size-11 cursor-pointer items-center justify-center rounded-full text-white hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent";

const sideButtonClass =
  "absolute top-1/2 flex size-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/75 focus-visible:outline-2 focus-visible:outline-white disabled:invisible";

// A product's photos over the whole screen, to look closely. Zoom by pinching, double-tapping,
// clicking or scrolling, or with the buttons and the + and - keys; drag to look around a zoomed
// photo. Swipes, the arrow buttons and the arrow keys move between photos; Escape closes it.
// A native <dialog>, so focus stays inside it.
export default function PhotoViewer({ photos, name, start, onClose }: {
  photos: string[];
  name: string;
  start: number;
  // With the photo shown last, so the gallery can show it too
  onClose: (index: number) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(start);
  const [view, setView] = useState<View>(FITTED);
  // Off while a finger or the mouse moves the photo, so it keeps up without lagging behind
  const [smooth, setSmooth] = useState(true);
  // The photo's own size, to know how far a zoomed photo can be moved before its edge shows
  const photoSize = useRef<{ width: number; height: number } | null>(null);
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<Gesture | null>(null);
  const lastTap = useRef<{ time: number; at: Point } | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    // Focused here because React's autoFocus runs before the window opens
    closeRef.current?.focus();
    // The page behind stays where it was
    const root = document.documentElement;
    const overflow = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = overflow;
    };
  }, []);

  // Where an event happened, from the middle of the photo's area
  function pointOf(event: { clientX: number; clientY: number }): Point {
    const box = areaRef.current?.getBoundingClientRect();
    if (!box) return { x: 0, y: 0 };
    return { x: event.clientX - box.left - box.width / 2, y: event.clientY - box.top - box.height / 2 };
  }

  // Keeps a zoomed photo covering the area: it can't be moved so far that empty space shows beside it
  function settle(next: View): View {
    const box = areaRef.current?.getBoundingClientRect();
    const scale = clamp(next.scale, 1, MAX_ZOOM);
    if (!box || scale === 1) return FITTED;
    // The photo is fitted inside the area, so one side may fall short of it
    const ratio = photoSize.current ? photoSize.current.width / photoSize.current.height : box.width / box.height;
    const width = Math.min(box.width, box.height * ratio);
    const height = Math.min(box.height, box.width / ratio);
    const maxX = Math.max(0, (width * scale - box.width) / 2);
    const maxY = Math.max(0, (height * scale - box.height) / 2);
    return { scale, x: clamp(next.x, -maxX, maxX), y: clamp(next.y, -maxY, maxY) };
  }

  function animateTo(next: View) {
    setSmooth(true);
    setView(settle(next));
  }

  function zoomBy(factor: number) {
    animateTo(zoomAround(view, view.scale * factor, { x: 0, y: 0 }));
  }

  function toggleZoom(at: Point) {
    animateTo(view.scale > 1 ? FITTED : zoomAround(view, TAP_ZOOM, at));
  }

  function go(next: number) {
    if (next < 0 || next >= photos.length || next === index) return;
    photoSize.current = null;
    gesture.current = null;
    setIndex(next);
    setSmooth(true);
    setView(FITTED);
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    // Moves keep coming here even when the finger slides off the area
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, pointOf(event));
    const [first, second] = [...pointers.current.values()];
    if (second) {
      gesture.current = { kind: "pinch", distance: distance(first, second) || 1, middle: middle(first, second), from: view };
    } else {
      gesture.current = { kind: "drag", start: first, from: view, moved: false };
    }
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, pointOf(event));
    const current = gesture.current;
    const [first, second] = [...pointers.current.values()];
    if (current?.kind === "pinch" && second) {
      // The spot that was between the fingers stays between them, so two fingers also move the photo
      const now = middle(first, second);
      const scale = clamp((current.from.scale * distance(first, second)) / current.distance, 1, MAX_ZOOM);
      const grow = scale / current.from.scale;
      setSmooth(false);
      setView(
        settle({ scale, x: now.x - (current.middle.x - current.from.x) * grow, y: now.y - (current.middle.y - current.from.y) * grow }),
      );
    } else if (current?.kind === "drag") {
      const dx = first.x - current.start.x;
      const dy = first.y - current.start.y;
      if (!current.moved && Math.hypot(dx, dy) > TAP_SLOP_PX) current.moved = true;
      // An unzoomed photo stays put: the drag may be a swipe to the next one
      if (current.moved && view.scale > 1) {
        setSmooth(false);
        setView(settle({ ...current.from, x: current.from.x + dx, y: current.from.y + dy }));
      }
    }
  }

  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(event.pointerId)) return;
    const at = pointOf(event);
    pointers.current.delete(event.pointerId);
    const ended = gesture.current;
    setSmooth(true);

    if (ended?.kind === "pinch") {
      // A finger still down carries on moving the photo from here
      const [left] = [...pointers.current.values()];
      gesture.current = left ? { kind: "drag", start: left, from: view, moved: true } : null;
      return;
    }
    gesture.current = null;
    if (!ended || event.type === "pointercancel") return;

    if (ended.moved) {
      const dx = at.x - ended.start.x;
      const dy = at.y - ended.start.y;
      if (view.scale === 1 && Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy)) go(dx < 0 ? index + 1 : index - 1);
      return;
    }
    // A click zooms at once. Fingers need two quick taps, as in phones' own photo apps.
    if (event.pointerType === "mouse") {
      toggleZoom(at);
      return;
    }
    const previous = lastTap.current;
    if (previous && event.timeStamp - previous.time < DOUBLE_TAP_MS && distance(previous.at, at) < 30) {
      lastTap.current = null;
      toggleZoom(at);
    } else {
      lastTap.current = { time: event.timeStamp, at };
    }
  }

  // Scrolling zooms around the pointer, and so does pinching on a laptop's trackpad, which the
  // browser reports as scrolling with Ctrl held. Without preventDefault it would zoom the page.
  const onWheel = useEffectEvent((event: WheelEvent) => {
    event.preventDefault();
    const factor = Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.002));
    setSmooth(false);
    setView(settle(zoomAround(view, view.scale * factor, pointOf(event))));
  });

  useEffect(() => {
    const area = areaRef.current;
    if (!area) return;
    // React's own wheel listener can't call preventDefault, so this one is added by hand
    const listener = (event: WheelEvent) => onWheel(event);
    area.addEventListener("wheel", listener, { passive: false });
    return () => area.removeEventListener("wheel", listener);
  }, []);

  function onKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const actions: Record<string, () => void> = {
      ArrowLeft: () => go(index - 1),
      ArrowRight: () => go(index + 1),
      "+": () => zoomBy(ZOOM_STEP),
      "=": () => zoomBy(ZOOM_STEP),
      "-": () => zoomBy(1 / ZOOM_STEP),
      "0": () => animateTo(FITTED),
    };
    const action = actions[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  }

  const photo = photos[index];
  const zoomed = view.scale > 1;

  return (
    <dialog
      ref={dialogRef}
      aria-label={`Photos of ${name}`}
      onClose={() => onClose(index)}
      onKeyDown={onKeyDown}
      className="m-0 h-dvh max-h-none w-full max-w-none border-0 bg-neutral-950 p-0 text-white backdrop:bg-neutral-950 open:flex open:flex-col"
    >
      <div className="flex shrink-0 items-center justify-between gap-2 px-2 py-2 sm:px-4">
        <p aria-live="polite" className="pl-2 text-sm text-white/80">
          <span className="sr-only">Photo </span>
          {index + 1}
          <span aria-hidden="true"> / </span>
          <span className="sr-only"> of </span>
          {photos.length}
        </p>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => zoomBy(1 / ZOOM_STEP)} disabled={!zoomed} className={toolButtonClass}>
            <ZoomOut className="size-5" aria-hidden="true" />
            <span className="sr-only">Zoom out</span>
          </button>
          <button type="button" onClick={() => zoomBy(ZOOM_STEP)} disabled={view.scale >= MAX_ZOOM} className={toolButtonClass}>
            <ZoomIn className="size-5" aria-hidden="true" />
            <span className="sr-only">Zoom in</span>
          </button>
          <button ref={closeRef} type="button" onClick={() => dialogRef.current?.close()} className={toolButtonClass}>
            <X className="size-6" aria-hidden="true" />
            <span className="sr-only">Close</span>
          </button>
        </div>
      </div>

      <div
        ref={areaRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        // The browser's own panning and zooming would fight the photo's
        className={`relative min-h-0 flex-1 touch-none overflow-hidden select-none ${
          zoomed ? "cursor-grab active:cursor-grabbing" : "cursor-zoom-in"
        }`}
      >
        <div
          className={`absolute inset-0 ${smooth ? "transition-transform duration-200 ease-out motion-reduce:transition-none" : ""}`}
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
        >
          {/* The gallery's copy shows straight away; the sharper one covers it once loaded */}
          <Image key={`${photo}-gallery`} src={photo} alt="" fill sizes={GALLERY_SIZES} draggable={false} className="object-contain" />
          <Image
            key={photo}
            src={photo}
            alt={`${name}, photo ${index + 1} of ${photos.length}`}
            fill
            // Sharp enough to zoom into, on any screen
            sizes="200vw"
            draggable={false}
            onLoad={(event) => {
              photoSize.current = { width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight };
            }}
            className="object-contain"
          />
        </div>

        {photos.length > 1 && (
          <>
            <button
              type="button"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => go(index - 1)}
              disabled={index === 0}
              className={`${sideButtonClass} left-2 sm:left-4`}
            >
              <ChevronLeft className="size-6" aria-hidden="true" />
              <span className="sr-only">Previous photo</span>
            </button>
            <button
              type="button"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => go(index + 1)}
              disabled={index === photos.length - 1}
              className={`${sideButtonClass} right-2 sm:right-4`}
            >
              <ChevronRight className="size-6" aria-hidden="true" />
              <span className="sr-only">Next photo</span>
            </button>
          </>
        )}
      </div>

      <p className="shrink-0 px-4 py-3 text-center text-sm text-white/70">
        <span className="pointer-coarse:hidden">Click or scroll to zoom. Drag to look around.</span>
        <span className="hidden pointer-coarse:inline">
          Pinch or double-tap to zoom.{photos.length > 1 && " Swipe for more photos."}
        </span>
      </p>
    </dialog>
  );
}
