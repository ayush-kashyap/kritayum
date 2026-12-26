import Image from "next/image";
import { Download, Palette } from "lucide-react";
import { formatRupees } from "@/app/lib/cart-rules";
import PrintPreviewButton from "@/app/components/print-preview-button";
import { PRINT_AREA_INFO, printsSharp, type DesignView } from "@/app/lib/custom-print";

// The squares behind a design, so a clear background shows as clear
const checkerboard = {
  backgroundImage: "repeating-conic-gradient(rgb(128 128 128 / 0.16) 0 25%, transparent 0 50%)",
  backgroundSize: "12px 12px",
};

// A custom print's design under an item in the cart and on order pages: each place with its image
// and what printing there costs, and the customer's note. forShop adds what the shop needs to print
// it: the file's name and size, how sharp it will print, and a link to the full image.
export default function DesignSummary({ design, forShop = false, className = "mt-3" }: { design: DesignView; forShop?: boolean; className?: string }) {
  // The places the shop marked on a product photo, which can be previewed there
  const marked = design.prints.flatMap(({ area, url, spot }) => (spot && url ? [{ area, src: url, spot }] : []));
  return (
    <div className={`rounded-xl border border-primary/20 bg-primary/5 p-3 ${className}`}>
      <p className="flex items-center gap-1.5 text-sm font-bold text-brand">
        <Palette className="size-4 shrink-0" aria-hidden="true" />
        {forShop ? "Customer's design" : "Printed with your design"}
        {design.extra > 0 && <span className="font-normal text-muted-foreground">· {formatRupees(design.extra)} printing a piece</span>}
      </p>
      <ul className={`mt-2 gap-2 ${forShop ? "grid grid-cols-1 sm:grid-cols-2" : "flex flex-wrap"}`}>
        {design.prints.map((print) => {
          const info = PRINT_AREA_INFO[print.area];
          return (
            <li key={print.area} className="flex min-w-0 items-center gap-2.5 rounded-lg border bg-card p-1.5 pr-3">
              <a
                href={print.url}
                target="_blank"
                rel="noopener noreferrer"
                className={`relative shrink-0 overflow-hidden rounded-md border ${forShop ? "size-16" : "size-11"}`}
                style={checkerboard}
              >
                <Image src={print.url} alt={`Design for the ${info.label.toLowerCase()}`} fill sizes={forShop ? "64px" : "44px"} className="object-contain" />
              </a>
              <span className="min-w-0 text-xs">
                <span className="block font-bold text-foreground">{info.label}</span>
                {forShop ? (
                  <>
                    <span className="block truncate text-muted-foreground" title={print.name}>
                      {print.name}
                    </span>
                    <span className={`block ${printsSharp(print.area, print.width, print.height) ? "text-muted-foreground" : "font-bold text-amber-700 dark:text-amber-400"}`}>
                      {print.width} × {print.height} px{printsSharp(print.area, print.width, print.height) ? "" : ", may print blurry"}
                    </span>
                    <a
                      href={print.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-0.5 inline-flex items-center gap-1 font-bold text-brand hover:underline"
                    >
                      <Download className="size-3.5" aria-hidden="true" />
                      Full image
                    </a>
                  </>
                ) : (
                  <span className="block text-muted-foreground">{print.price > 0 ? `+${formatRupees(print.price)}` : "Free"}</span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {design.note && (
        <p className="mt-2 text-sm whitespace-pre-line text-foreground/80">
          <span className="font-bold">{forShop ? "Their note: " : "Your note: "}</span>
          {design.note}
        </p>
      )}
      {marked.length > 0 && <PrintPreviewButton prints={marked} forShop={forShop} />}
    </div>
  );
}
