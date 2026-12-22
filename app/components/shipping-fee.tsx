import { formatRupees } from "@/app/lib/cart-rules";

// The shipping fee in a price summary: what's charged, with the fees struck out when they were
// waived on the customer's first order. Used by the cart, checkout and order pages.
export default function ShippingFee({ charged, waived }: { charged: number; waived: number }) {
  if (waived > 0) {
    return (
      <>
        <s className="mr-1.5 text-muted-foreground">
          <span className="sr-only">Usually </span>
          {formatRupees(waived + charged)}
        </s>
        {charged === 0 ? "Free" : formatRupees(charged)}
      </>
    );
  }
  return <>{charged === 0 ? "Free" : formatRupees(charged)}</>;
}
