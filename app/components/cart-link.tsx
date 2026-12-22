import Link from "next/link";
import { ShoppingBag } from "lucide-react";

// The bag in the header: leads to the cart, and shows how many items are in it
export default function CartLink({ count = 0 }: { count?: number }) {
  return (
    <Link
      href="/cart"
      className="relative flex p-2"
      aria-label={count > 0 ? `Cart, ${count} ${count === 1 ? "item" : "items"}` : "Cart"}
    >
      <ShoppingBag aria-hidden="true" />
      {count > 0 && (
        <span
          aria-hidden="true"
          className="absolute top-0.5 right-0.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-primary px-1 text-[11px] leading-none font-bold text-primary-foreground"
        >
          {count > 9 ? "9+" : count}
        </span>
      )}
    </Link>
  );
}
