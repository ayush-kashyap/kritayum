import Image from "next/image";
import Link from "next/link";
import { Palette, Shirt } from "lucide-react";
import { adminProductPath } from "@/app/lib/admin-links";
import { formatRupees } from "@/app/lib/cart-rules";
import { percentOff, productPath, type ProductCardView } from "@/app/lib/product-view";
import { AdminEditLink } from "./admin-edit";

// A product in a list: its photo, name, colour and price. Lists put cards in a grid of 2 columns
// on phones, 3 on tablets and 4 on wider screens, which the photo sizes below are chosen for.
// The whole card leads to the product's page; the built-in samples have none. A list that starts near
// the top of the page passes eager for its first row, whose photos are on screen when it opens.
export default function ProductCard({ product, eager = false }: { product: ProductCardView; eager?: boolean }) {
  const off = percentOff(product.price, product.mrp);
  const href = product.slug ? productPath(product.slug) : null;

  return (
    <article
      className={`group relative flex h-full flex-col rounded-2xl ${
        href ? "has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-4 has-[a:focus-visible]:outline-ring" : ""
      }`}
    >
      <div
        className="relative aspect-3/4 overflow-hidden rounded-2xl bg-card"
        style={product.sample ? { backgroundColor: product.sample.swatch } : undefined}
      >
        {product.image ? (
          <Image
            src={product.image}
            alt=""
            fill
            sizes="(min-width: 80rem) 18rem, (min-width: 64rem) 23vw, (min-width: 48rem) 31vw, 47vw"
            loading={eager ? "eager" : "lazy"}
            className={`object-cover ${href ? "transition-transform duration-500 group-hover:scale-105 motion-reduce:transition-none" : ""}`}
          />
        ) : (
          <Shirt
            className={`absolute inset-0 m-auto size-1/3 stroke-1 ${
              !product.sample ? "text-brand/30" : product.sample.darkSwatch ? "text-white/45" : "text-black/20"
            }`}
            aria-hidden="true"
          />
        )}
        {/* For admins. Above the link stretched over the card, so it's the one clicked. */}
        {href && (
          <AdminEditLink href={adminProductPath(product.id)} label={`Edit ${product.name}`} className="absolute top-2 right-2 z-10" />
        )}
        {product.sample && (
          <span className="absolute top-3 left-3 rounded-full bg-background/90 px-2.5 py-1 text-xs font-bold tracking-wider text-brand uppercase">
            Sample
          </span>
        )}
        {product.soldOut && (
          <span className="absolute top-3 left-3 rounded-full bg-foreground/85 px-2.5 py-1 text-xs font-bold tracking-wider text-background uppercase">
            Sold out
          </span>
        )}
        {product.customisable && !product.soldOut && (
          <span className="absolute bottom-3 left-3 flex items-center gap-1 rounded-full bg-background/90 px-2.5 py-1 text-xs font-bold text-brand shadow-sm">
            <Palette className="size-3.5" aria-hidden="true" />
            Add your design
          </span>
        )}
      </div>

      <h3 className="mt-3 line-clamp-2 leading-snug font-bold text-foreground">
        {href ? (
          // Stretched over the whole card, so the photo and price lead to the page too, while
          // screen readers hear one link named after the product
          <Link href={href} className="outline-none after:absolute after:inset-0 after:rounded-2xl group-hover:underline">
            {product.name}
          </Link>
        ) : (
          product.name
        )}
      </h3>
      {product.colour && <p className="mt-0.5 text-sm text-muted-foreground">{product.colour}</p>}
      <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2">
        <span className="font-bold text-foreground">{formatRupees(product.price)}</span>
        {off > 0 && (
          <>
            <s className="text-sm text-muted-foreground">
              <span className="sr-only">MRP </span>
              {formatRupees(product.mrp)}
            </s>
            <span className="text-sm font-bold text-destructive">{off}% off</span>
          </>
        )}
      </p>
    </article>
  );
}
