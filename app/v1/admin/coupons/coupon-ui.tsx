import { formatRupees } from "@/app/lib/cart-rules";
import { categoryLabel, type MenuCategory } from "@/app/lib/category-tree";
import { COUPON_STATUS_NAMES, formatCouponDate, type AdminCoupon, type CouponStatus } from "@/app/lib/coupon-rules";

// Pieces shared by the coupon pages of the admin panel

const STATUS_LOOKS: Record<CouponStatus, string> = {
  active: "bg-primary/10 text-brand",
  scheduled: "border border-primary/40 text-brand",
  paused: "border border-dashed border-muted-foreground/60 text-muted-foreground",
  expired: "bg-muted-foreground/10 text-muted-foreground",
  "used-up": "bg-muted-foreground/10 text-muted-foreground",
};

export function CouponStatusBadge({ status }: { status: CouponStatus }) {
  return (
    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap ${STATUS_LOOKS[status]}`}>
      {COUPON_STATUS_NAMES[status]}
    </span>
  );
}

// "All products", "Women › Western Wear" or "3 products", with "not on sale items" when they're left out
export function scopeText(coupon: AdminCoupon, tree: MenuCategory[]) {
  let text = "All products";
  if (coupon.scope === "categories") {
    const names = coupon.categories.map((path) => categoryLabel(tree, path) ?? path);
    text = names.length <= 2 ? names.join(", ") : `${names.length} categories`;
  } else if (coupon.scope === "products") {
    text = coupon.products.length === 1 ? "1 product" : `${coupon.products.length} products`;
  }
  return coupon.excludeSaleItems ? `${text}, not on sale items` : text;
}

// "From ₹999 · first order" and the like; empty when it has no conditions
export function conditionsText(coupon: AdminCoupon) {
  return [coupon.minSpend ? `From ${formatRupees(coupon.minSpend)}` : null, coupon.firstOrderOnly ? "First order" : null]
    .filter(Boolean)
    .join(" · ");
}

// "1 Dec 2026 – 31 Dec 2026", "Till 31 Dec 2026", "From 1 Dec 2026" or "No end date"
export function datesText(coupon: Pick<AdminCoupon, "startsAt" | "endsAt">) {
  if (coupon.startsAt && coupon.endsAt) return `${formatCouponDate(coupon.startsAt)} – ${formatCouponDate(coupon.endsAt)}`;
  if (coupon.endsAt) return `Till ${formatCouponDate(coupon.endsAt)}`;
  if (coupon.startsAt) return `From ${formatCouponDate(coupon.startsAt)}`;
  return "No end date";
}

// "12 of 100 used", or "12 used" without a limit
export function usesText(coupon: Pick<AdminCoupon, "uses" | "maxUses">) {
  return coupon.maxUses ? `${coupon.uses.toLocaleString("en-IN")} of ${coupon.maxUses.toLocaleString("en-IN")} used` : `${coupon.uses.toLocaleString("en-IN")} used`;
}
