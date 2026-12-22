"use client";

import Image, { type StaticImageData } from "next/image";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore, type FocusEvent } from "react";

export type Banner = {
  image: StaticImageData;
  // Everything the banner says, for screen readers
  alt: string;
};

const ADVANCE_EVERY_MS = 6_000;
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function subscribeToMotionSetting(onChange: () => void) {
  const query = matchMedia(REDUCED_MOTION);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

const wantsReducedMotion = () => matchMedia(REDUCED_MOTION).matches;

// Slides go by scrolling the strip, so swiping on a phone and the buttons move the same way
function scrollToBanner(strip: HTMLElement, index: number) {
  strip.scrollTo({ left: index * strip.clientWidth, behavior: wantsReducedMotion() ? "auto" : "smooth" });
}

const arrowClass =
  "absolute top-1/2 hidden size-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-background/85 text-brand shadow-md hover:bg-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring lg:flex";

// The home page's offers, one at a time. They move on by themselves every few seconds, unless the
// visitor pauses them, picks one, points at or tabs into them, or has asked their device for
// less motion.
export default function BannerCarousel({ banners, label }: { banners: Banner[]; label: string }) {
  const stripRef = useRef<HTMLDivElement>(null);
  const playButtonRef = useRef<HTMLButtonElement>(null);
  const [current, setCurrent] = useState(0);
  // null until the visitor presses pause, play or a banner's button
  const [playChoice, setPlayChoice] = useState<boolean | null>(null);
  const [held, setHeld] = useState(false);
  const reducedMotion = useSyncExternalStore(subscribeToMotionSetting, wantsReducedMotion, () => false);
  const canPlay = banners.length > 1;
  const playing = canPlay && (playChoice ?? !reducedMotion);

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

  useEffect(() => {
    const strip = stripRef.current;
    if (!strip || !playing || held) return;
    const timer = setTimeout(() => scrollToBanner(strip, (current + 1) % banners.length), ADVANCE_EVERY_MS);
    return () => clearTimeout(timer);
  }, [playing, held, current, banners.length]);

  // Picking a banner stops the others from taking its place
  function show(index: number) {
    if (!stripRef.current) return;
    setPlayChoice(false);
    scrollToBanner(stripRef.current, (index + banners.length) % banners.length);
  }

  // Holding still while focus is inside, except on the play button, which would undo pressing it
  const hold = (event: FocusEvent) => setHeld(event.target !== playButtonRef.current);
  const release = (event: FocusEvent) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setHeld(false);
  };

  return (
    <section aria-roledescription="carousel" aria-label={label} onFocus={hold} onBlur={release}>
      {/* Pointing at a banner holds it; the buttons below don't, so pressing play starts at once */}
      <div
        className="relative"
        onPointerEnter={(event) => event.pointerType === "mouse" && setHeld(true)}
        onPointerLeave={() => setHeld(false)}
      >
        <div
          ref={stripRef}
          // Screen readers hear the new banner when it changes at the visitor's request, not every few seconds
          aria-live={playing ? "off" : "polite"}
          className="flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain rounded-2xl [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {banners.map((banner, index) => (
            <div
              key={banner.image.src}
              role="group"
              aria-roledescription="slide"
              aria-label={`${index + 1} of ${banners.length}`}
              className="w-full shrink-0 snap-start"
            >
              <Image
                src={banner.image}
                alt={banner.alt}
                placeholder="blur"
                sizes="(min-width: 80rem) 77rem, 100vw"
                preload={index === 0}
                fetchPriority={index === 0 ? "high" : undefined}
                className="h-auto w-full"
              />
            </div>
          ))}
        </div>

        {canPlay && (
          <>
            <button type="button" onClick={() => show(current - 1)} className={`${arrowClass} left-4`}>
              <ChevronLeft className="size-5" aria-hidden="true" />
              <span className="sr-only">Previous offer</span>
            </button>
            <button type="button" onClick={() => show(current + 1)} className={`${arrowClass} right-4`}>
              <ChevronRight className="size-5" aria-hidden="true" />
              <span className="sr-only">Next offer</span>
            </button>
          </>
        )}
      </div>

      {canPlay && (
        <div className="mt-3 flex items-center justify-center gap-1">
          <button
            ref={playButtonRef}
            type="button"
            onClick={() => setPlayChoice(!playing)}
            className="flex size-8 cursor-pointer items-center justify-center rounded-full text-brand hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {playing ? (
              <Pause className="size-4" aria-hidden="true" />
            ) : (
              <Play className="size-4" aria-hidden="true" />
            )}
            <span className="sr-only">{playing ? "Stop moving the offers" : "Move through the offers"}</span>
          </button>
          {banners.map((banner, index) => (
            <button
              key={banner.image.src}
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
              <span className="sr-only">Offer {index + 1}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
