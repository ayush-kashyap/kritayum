import type { Metadata } from "next";
import NotFoundContent from "@/app/components/not-found-content";
import ShopFrame from "@/app/components/shop-frame";

export const metadata: Metadata = { title: "Page not found | Kritayum" };

// For addresses that aren't there: outside the shop's layout, so with the shop's frame of its own.
// Shop pages that call notFound() get (shop)/not-found.tsx, inside their layout; the admin panel has
// its own (v1/admin/not-found.tsx).
export default function NotFound() {
  return (
    <ShopFrame>
      <NotFoundContent />
    </ShopFrame>
  );
}
