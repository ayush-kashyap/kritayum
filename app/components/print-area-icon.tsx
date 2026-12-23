import type { PrintArea } from "@/app/lib/custom-print";

// A T-shirt drawn from the front (or the back, for back prints) with the place a design goes filled
// in. The wearer's left is the picture's right, as when facing them. Decorative: the place's name is
// always written beside it.
const PLACES: Record<PrintArea, string> = {
  front: "M17 17h14v14H17z",
  back: "M16 15h16v17H16z",
  "left-chest": "M27 15h6v6h-6z",
  "left-sleeve": "M38.6 10.2 43.6 14.4 41.1 17.7 37.6 15.3z",
  "right-sleeve": "M9.4 10.2 4.4 14.4 6.9 17.7 10.4 15.3z",
};

export default function PrintAreaIcon({ area, className = "size-10" }: { area: PrintArea; className?: string }) {
  // The back's neckline sits higher than the front's
  const collar = area === "back" ? "Q24 8.5 16 6" : "Q24 12 16 6";
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className={className}>
      <path
        d={`M16 6 9.5 8.5 3 14.5 7 20l4-3v25h26V17l4 3 4-5.5-6.5-6L32 6${collar}Z`}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
        className="opacity-60"
      />
      <path d={PLACES[area]} className="fill-primary" />
    </svg>
  );
}
