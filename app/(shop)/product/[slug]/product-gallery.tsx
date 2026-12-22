"use client";

import Image from "next/image";
import { ChevronLeft, ChevronRight, Shirt, ZoomIn } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import PhotoViewer from "./photo-viewer";

const wantsReducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// Photos change by scrolling the strip, so swiping on a phone and the buttons move the same way
function scrollToPhoto(strip: HTMLElement, index: number, smooth = true) {
  strip.scrollTo({ left: index * strip.clientWidth, behavior: smooth && !wantsReducedMotion() ? "smooth" : "auto" });
}

const arrowClass =
  "absolute top-1/2 hidden size-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-background/85 text-brand shadow-md hover:bg-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:invisible md:flex";

// The main photo fills its column: all of a phone's width, at most half a tablet's, and at most
// about 40rem on wide screens (less on short screens, see the product page's layout). Keep in step
// with GALLERY_SIZES in photo-viewer.tsx.
const PHOTO_SIZES = "(min-width: 80rem) 40rem, (min-width: 48rem) 50vw, 100vw";

// How much the photo grows under the mouse
const HOVER_ZOOM_CLASS = "scale-250";

// One photo in the strip. With a mouse, the photo grows where it's pointed at, to look closer
// without leaving the page; a click or tap opens it over the whole screen.
function GallerySlide({ photo, alt, index, total, onOpen }: {
  photo: string;
  alt: string;
  index: number;
  total: number;
  onOpen: () => void;
}) {
  const [zoomed, setZoomed] = useState(false);
  // A sharper copy, loaded the first time the photo is pointed at, so the enlarged photo isn't blurry
  const [sharp, setSharp] = useState(false);

  // The photo grows from the spot under the pointer, so moving the mouse looks around it
  function follow(event: PointerEvent<HTMLButtonElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--zoom-x", `${((event.clientX - box.left) / box.width) * 100}%`);
    event.currentTarget.style.setProperty("--zoom-y", `${((event.clientY - box.top) / box.height) * 100}%`);
  }

  return (
    <div
      role="group"
      aria-roledescription="slide"
      aria-label={`${index + 1} of ${total}`}
      className="relative aspect-square w-full shrink-0 snap-start"
    >
      <button
        type="button"
        onClick={() => {
          setZoomed(false);
          onOpen();
        }}
        // Only a mouse: fingers tap to open the photo instead
        onPointerEnter={(event) => {
          if (event.pointerType !== "mouse") return;
          follow(event);
          setSharp(true);
          setZoomed(true);
        }}
        onPointerMove={(event) => {
          if (event.pointerType === "mouse") follow(event);
        }}
        onPointerLeave={() => setZoomed(false)}
        aria-label={`Zoom in on ${alt}`}
        className="absolute inset-0 block cursor-zoom-in overflow-hidden focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-ring"
      >
        <span
          className={`absolute inset-0 block transition-transform duration-300 ease-out motion-reduce:transition-none ${zoomed ? HOVER_ZOOM_CLASS : ""}`}
          style={{ transformOrigin: "var(--zoom-x, 50%) var(--zoom-y, 50%)" }}
        >
          <Image
            src={photo}
            alt={alt}
            fill
            sizes={PHOTO_SIZES}
            // The first photo is the biggest thing on the page, so it loads before anything else
            preload={index === 0}
            fetchPriority={index === 0 ? "high" : undefined}
            className="object-contain"
          />
          {sharp && <Image src={photo} alt="" fill sizes="100rem" className="object-contain" />}
        </span>
      </button>
    </div>
  );
}

// A product's photos, one at a time, each shown whole in a square (photos of another shape get a
// plain band beside them rather than losing their edges). Phones swipe between them, with dots to
// show where they are; wide screens also get arrows and a column of thumbnails. Any photo opens
// over the whole screen to zoom into.
export default function ProductGallery({ photos, name }: { photos: string[]; name: string }) {
  const stripRef = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(0);
  // The photo open over the whole screen, if any
  const [viewing, setViewing] = useState<number | null>(null);
  const many = photos.length > 1;

  // Follows the strip, however it was moved
  useEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;
    const follow = () => {
      if (strip.clientWidth > 0) setCurrent(Math.round(strip.scrollLeft / strip.clientWidth));
    };
    strip.addEventListener("scroll", follow, { passive: true });
    return () => strip.removeEventListener("scroll", follow);
  }, []);

  if (photos.length === 0) {
    return (
      <div className="relative aspect-square overflow-hidden rounded-2xl bg-card">
        <Shirt className="absolute inset-0 m-auto size-1/3 stroke-1 text-brand/30" aria-hidden="true" />
        <p className="absolute inset-x-0 bottom-6 text-center text-sm text-muted-foreground">Photos coming soon</p>
      </div>
    );
  }

  function show(index: number) {
    if (stripRef.current) scrollToPhoto(stripRef.current, Math.min(Math.max(index, 0), photos.length - 1));
  }

  // Back from the whole-screen view: the gallery shows the photo looked at last, and the keyboard
  // carries on from it
  function closeViewer(index: number) {
    setViewing(null);
    const strip = stripRef.current;
    if (!strip) return;
    scrollToPhoto(strip, index, false);
    strip.querySelectorAll<HTMLButtonElement>("button")[index]?.focus({ preventScroll: true });
  }

  const altFor = (index: number) => (many ? `${name}, photo ${index + 1}` : name);

  return (
    <section
      aria-roledescription="carousel"
      aria-label={`Photos of ${name}`}
      className={many ? "lg:grid lg:grid-cols-[5rem_minmax(0,1fr)] lg:gap-4" : undefined}
    >
      {many && (
        // As tall as the main photo, scrolling when there are more thumbnails than fit
        <div className="relative hidden lg:block">
          <ul className="absolute inset-0 flex flex-col gap-3 overflow-y-auto overscroll-contain [scrollbar-width:thin]">
            {photos.map((photo, index) => (
              <li key={photo} className="shrink-0">
                <button
                  type="button"
                  onClick={() => show(index)}
                  aria-current={index === current ? "true" : undefined}
                  className={`relative block aspect-square w-full cursor-pointer overflow-hidden rounded-xl border-2 bg-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
                    index === current ? "border-primary" : "border-transparent opacity-70 hover:opacity-100"
                  }`}
                >
                  <Image src={photo} alt="" fill sizes="5rem" className="object-cover" />
                  <span className="sr-only">
                    Show photo {index + 1} of {photos.length}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="group relative">
        <div
          ref={stripRef}
          className="flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain rounded-2xl bg-card [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {photos.map((photo, index) => (
            <GallerySlide
              key={photo}
              photo={photo}
              alt={altFor(index)}
              index={index}
              total={photos.length}
              onOpen={() => setViewing(index)}
            />
          ))}
        </div>

        {/* Says the photo can be zoomed. Out of the way while the mouse is zooming it. */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute right-3 bottom-3 flex items-center gap-1.5 rounded-full bg-background/90 px-3 py-1.5 text-xs font-bold text-brand shadow-sm transition-opacity group-hover:opacity-0 motion-reduce:transition-none"
        >
          <ZoomIn className="size-4" />
          <span className="pointer-fine:hidden">Tap to zoom</span>
          <span className="hidden pointer-fine:inline">Click to zoom</span>
        </span>

        {many && (
          <>
            <button type="button" onClick={() => show(current - 1)} disabled={current === 0} className={`${arrowClass} left-3`}>
              <ChevronLeft className="size-5" aria-hidden="true" />
              <span className="sr-only">Previous photo</span>
            </button>
            <button
              type="button"
              onClick={() => show(current + 1)}
              disabled={current === photos.length - 1}
              className={`${arrowClass} right-3`}
            >
              <ChevronRight className="size-5" aria-hidden="true" />
              <span className="sr-only">Next photo</span>
            </button>
          </>
        )}
      </div>

      {many && (
        <div className="mt-2 flex items-center justify-center gap-1 lg:hidden">
          {photos.map((photo, index) => (
            <button
              key={photo}
              type="button"
              onClick={() => show(index)}
              aria-current={index === current ? "true" : undefined}
              className="group flex h-8 min-w-6 cursor-pointer items-center justify-center px-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <span
                aria-hidden="true"
                className={`h-2 rounded-full transition-all motion-reduce:transition-none ${
                  index === current ? "w-6 bg-primary" : "w-2 bg-primary/30 group-hover:bg-primary/60"
                }`}
              />
              <span className="sr-only">
                Photo {index + 1} of {photos.length}
              </span>
            </button>
          ))}
        </div>
      )}

      {viewing !== null && <PhotoViewer photos={photos} name={name} start={viewing} onClose={closeViewer} />}
    </section>
  );
}
