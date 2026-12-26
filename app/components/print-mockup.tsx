"use client";

import { LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { PRINT_AREA_INFO, TOP_ALIGNED_AREAS, type PrintArea, type PrintSpot } from "@/app/lib/custom-print";
import { imageUrl } from "@/app/lib/product-view";

// Customers' designs drawn on the product's own photos, where the shop marked each place (see
// PrintSpot), so they see roughly how the printed piece will look. The design follows the fabric:
// it bends a little with the folds, darkens in their shadows, lightens in the highlights and takes
// on the cloth's texture. Drawn in the browser on a canvas; nothing is sent anywhere.

// src: the design's address, or the device's own copy of a file being uploaded (blob:)
export type MockupPrint = { area: PrintArea; src: string; spot: PrintSpot };

// Images are read pixel by pixel, which browsers only allow for images from this site. So photos and
// designs in the bucket come through the site's own image service (as next/image shows them), at a
// width it serves (images.deviceSizes) and its one quality (images.qualities), and files on the
// device are read as they are.
const MOCKUP_WIDTH = 1080;
function sameSite(src: string) {
  return /^(blob|data):/.test(src) ? src : `/_next/image?url=${encodeURIComponent(src)}&w=${MOCKUP_WIDTH}&q=75`;
}

// The longest a photo is drawn, in pixels: sharp in a window on a phone or a laptop
const MAX_SIDE = 1200;
// How much of the design's colour the ink gives: a print shows a hint of the fabric through it
// on a plain fabric. On a bold pattern almost none does: the print covers it.
const INK = 0.95;

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = document.createElement("img");
    image.decoding = "async";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Couldn't load ${src}`));
    image.src = src;
  });
}

const clamp = (value: number, low: number, high: number) => (value < low ? low : value > high ? high : value);

// A box blur of width 2r + 1 across, then down, with the edges repeated
function boxBlur(source: Float32Array, width: number, height: number, r: number) {
  const across = new Float32Array(source.length);
  const result = new Float32Array(source.length);
  const span = 2 * r + 1;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let sum = 0;
    for (let i = -r; i <= r; i++) sum += source[row + Math.min(width - 1, Math.max(0, i))];
    for (let x = 0; x < width; x++) {
      across[row + x] = sum / span;
      sum += source[row + Math.min(width - 1, x + r + 1)] - source[row + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < width; x++) {
    let sum = 0;
    for (let i = -r; i <= r; i++) sum += across[Math.min(height - 1, Math.max(0, i)) * width + x];
    for (let y = 0; y < height; y++) {
      result[y * width + x] = sum / span;
      sum += across[Math.min(height - 1, y + r + 1) * width + x] - across[Math.max(0, y - r) * width + x];
    }
  }
  return result;
}

// What drawing on a photo needs, worked out once for each photo: its pixels, its brightness lightly
// smoothed (the folds' shape, without the weave) and heavily smoothed (the fabric's own shade, without
// the folds), and how much the fabric shows through a print at each pixel. That's less where the
// fabric has a bold pattern, like checks or stripes: its light and dark are the cloth's colours, not
// folds, and a print covers them.
type Photo = { width: number; height: number; pixels: Uint8ClampedArray; folds: Float32Array; shade: Float32Array; through: Float32Array };
const photos = new Map<string, Promise<Photo>>();
// Each photo takes about 17 MB, so only the last few are kept
const PHOTOS_KEPT = 3;

function readPhoto(src: string) {
  const known = photos.get(src);
  if (known) {
    photos.delete(src);
    photos.set(src, known);
    return known;
  }
  const reading = loadImage(src).then((image) => {
    const scale = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    context.drawImage(image, 0, 0, width, height);
    const pixels = context.getImageData(0, 0, width, height).data;
    const brightness = new Float32Array(width * height);
    for (let i = 0; i < brightness.length; i++) brightness[i] = 0.299 * pixels[i * 4] + 0.587 * pixels[i * 4 + 1] + 0.114 * pixels[i * 4 + 2];
    const side = Math.min(width, height);
    const folds = boxBlur(brightness, width, height, Math.max(1, Math.round(side * 0.003)));
    const wide = Math.max(4, Math.round(side * 0.035));
    const mean = boxBlur(brightness, width, height, wide);
    const shade = boxBlur(mean, width, height, wide);
    // How much the brightness varies around each pixel: folds on a plain fabric vary it a little, a
    // pattern a lot
    const squares = boxBlur(
      brightness.map((value) => value * value),
      width,
      height,
      wide,
    );
    const through = new Float32Array(brightness.length);
    for (let i = 0; i < through.length; i++) through[i] = clamp(1 - (Math.sqrt(Math.max(0, squares[i] - mean[i] * mean[i])) - 24) / 48, 0.08, 1);
    return { width, height, pixels, folds, shade, through };
  });
  photos.set(src, reading);
  // A photo that couldn't be loaded is tried again next time
  reading.catch(() => photos.delete(src));
  while (photos.size > PHOTOS_KEPT) photos.delete(photos.keys().next().value!);
  return reading;
}

// Draws each design on the photo, in its place, onto the canvas. Designs that couldn't be loaded are left out.
function draw(canvas: HTMLCanvasElement, photo: Photo, prints: { area: PrintArea; spot: PrintSpot; image: HTMLImageElement }[]) {
  const { width, height, pixels, folds, shade, through } = photo;
  const out = new ImageData(new Uint8ClampedArray(pixels), width, height);
  const result = out.data;
  // How far the folds bend the design, at the most, in pixels
  const maxBend = Math.max(1.5, Math.min(width, height) * 0.004);

  for (const { area, spot, image } of prints) {
    // The design as large as fits in the box, keeping its shape: at the top of the front and the back,
    // in the middle elsewhere
    const boxWidth = spot.w * width;
    const boxHeight = spot.h * height;
    const scale = Math.min(boxWidth / image.naturalWidth, boxHeight / image.naturalHeight);
    const designWidth = Math.max(1, Math.round(image.naturalWidth * scale));
    const designHeight = Math.max(1, Math.round(image.naturalHeight * scale));
    const left = spot.x * width + (boxWidth - designWidth) / 2;
    const top = spot.y * height + (TOP_ALIGNED_AREAS.includes(area) ? 0 : (boxHeight - designHeight) / 2);

    const sized = document.createElement("canvas");
    sized.width = designWidth;
    sized.height = designHeight;
    const sizedContext = sized.getContext("2d", { willReadFrequently: true })!;
    sizedContext.imageSmoothingQuality = "high";
    sizedContext.drawImage(image, 0, 0, designWidth, designHeight);
    const design = sizedContext.getImageData(0, 0, designWidth, designHeight).data;

    // The design's colour at a point between its pixels, blended from the four around it. Colours are
    // weighed by how solid each pixel is, so a clear background doesn't darken the edges.
    const sample = (u: number, v: number, into: Float32Array) => {
      into.fill(0);
      const x0 = Math.floor(u);
      const y0 = Math.floor(v);
      const fx = u - x0;
      const fy = v - y0;
      for (let j = 0; j < 2; j++) {
        const y = y0 + j;
        if (y < 0 || y >= designHeight) continue;
        for (let i = 0; i < 2; i++) {
          const x = x0 + i;
          if (x < 0 || x >= designWidth) continue;
          const weight = (i ? fx : 1 - fx) * (j ? fy : 1 - fy);
          const at = (y * designWidth + x) * 4;
          const alpha = (design[at + 3] / 255) * weight;
          into[0] += design[at] * alpha;
          into[1] += design[at + 1] * alpha;
          into[2] += design[at + 2] * alpha;
          into[3] += alpha;
        }
      }
    };

    const colour = new Float32Array(4);
    const fromX = clamp(Math.floor(left - maxBend), 1, width - 2);
    const toX = clamp(Math.ceil(left + designWidth + maxBend), 1, width - 2);
    const fromY = clamp(Math.floor(top - maxBend), 1, height - 2);
    const toY = clamp(Math.ceil(top + designHeight + maxBend), 1, height - 2);
    for (let y = fromY; y <= toY; y++) {
      for (let x = fromX; x <= toX; x++) {
        const i = y * width + x;
        // Folds bend the design along the slope of the fabric's shading
        const shows = through[i];
        const bendX = clamp((folds[i + 1] - folds[i - 1]) * 0.2 * shows, -maxBend, maxBend);
        const bendY = clamp((folds[i + width] - folds[i - width]) * 0.2 * shows, -maxBend, maxBend);
        sample(x - left + bendX, y - top + bendY, colour);
        const alpha = colour[3];
        if (alpha < 0.004) continue;
        // Shadows darken it and highlights lighten it, by how much the fabric there differs from its own
        // shade; the weave's fine detail shows through
        const light = 1 + (clamp((folds[i] + 24) / (shade[i] + 24), 0.55, 1.3) - 1) * shows;
        const at = i * 4;
        const weave = (0.299 * pixels[at] + 0.587 * pixels[at + 1] + 0.114 * pixels[at + 2] - folds[i]) * 0.35 * shows;
        const cover = alpha * (1 - (1 - INK) * shows);
        for (let c = 0; c < 3; c++) {
          const ink = (colour[c] / alpha) * light + weave;
          result[at + c] = result[at + c] * (1 - cover) + ink * cover;
        }
      }
    }
  }

  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")!.putImageData(out, 0, 0);
}

// One photo with the designs on it
function MockupPhoto({ photoKey, prints, label }: { photoKey: string; prints: MockupPrint[]; label: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const photoSrc = imageUrl(photoKey);
  // Drawn again whenever the photo, a design or a place changes
  const drawing = JSON.stringify([photoSrc, prints.map(({ area, src, spot }) => [area, src, spot.x, spot.y, spot.w, spot.h])]);
  const [done, setDone] = useState<{ drawing: string; ok: boolean } | null>(null);
  const status = !photoSrc ? "failed" : done?.drawing !== drawing ? "drawing" : done.ok ? "ready" : "failed";

  useEffect(() => {
    if (!photoSrc) return;
    let current = true;
    const [, places] = JSON.parse(drawing) as [string, [PrintArea, string, number, number, number, number][]];
    Promise.all([readPhoto(sameSite(photoSrc)), Promise.all(places.map(([, src]) => loadImage(sameSite(src)).catch(() => null)))]).then(
      ([photo, images]) => {
        if (!current || !canvasRef.current) return;
        const loaded = places.flatMap(([area, , x, y, w, h], index) => {
          const image = images[index];
          return image ? [{ area, image, spot: { image: photoKey, x, y, w, h } }] : [];
        });
        draw(canvasRef.current, photo, loaded);
        setDone({ drawing, ok: loaded.length > 0 });
      },
      () => {
        if (current) setDone({ drawing, ok: false });
      },
    );
    return () => {
      current = false;
    };
  }, [drawing, photoSrc, photoKey]);

  return (
    <figure className="min-w-0">
      <div className="relative overflow-hidden rounded-xl border bg-primary/5">
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={`Your design on the product: ${label}`}
          className={`block h-auto w-full ${status === "ready" ? "" : "invisible"}`}
          width={3}
          height={4}
        />
        {status !== "ready" && (
          <p className="absolute inset-0 flex items-center justify-center gap-2 p-4 text-center text-sm text-muted-foreground">
            {status === "drawing" ? (
              <>
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                Putting your design on…
              </>
            ) : (
              "The preview couldn't be shown."
            )}
          </p>
        )}
      </div>
      <figcaption className="mt-1.5 text-center text-sm font-bold text-foreground">{label}</figcaption>
    </figure>
  );
}

// The designs on the product, a photo for each photo the places are marked on (like the front and the
// back). Shows nothing when no place is marked.
export default function PrintMockups({ prints, className = "" }: { prints: MockupPrint[]; className?: string }) {
  const byPhoto = new Map<string, MockupPrint[]>();
  for (const print of prints) byPhoto.set(print.spot.image, [...(byPhoto.get(print.spot.image) ?? []), print]);
  if (byPhoto.size === 0) return null;
  return (
    <div className={`grid gap-3 ${byPhoto.size > 1 ? "grid-cols-1 min-[480px]:grid-cols-2" : "grid-cols-1"} ${className}`}>
      {[...byPhoto].map(([photoKey, onPhoto]) => (
        <MockupPhoto key={photoKey} photoKey={photoKey} prints={onPhoto} label={onPhoto.map(({ area }) => PRINT_AREA_INFO[area].label).join(" + ")} />
      ))}
    </div>
  );
}
