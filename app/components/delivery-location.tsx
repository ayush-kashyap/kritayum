import Link from "next/link";
import { MapPin } from "lucide-react";
import { isDatabaseUnavailable } from "@/app/lib/db";
import { MAX_ADDRESSES } from "@/app/lib/indian-states";
import { loginPathFor } from "@/app/lib/return-path";
import { getCurrentUser } from "@/app/lib/session";
import { DeliveryLabel, deliveryBoxClass, type DeliveryVariant } from "./delivery-label";
import DeliveryPicker, { type PickerAddress } from "./delivery-picker";

// The ?add=1 opens the "Add a new address" window on the addresses page
const ADD_ADDRESS_PATH = "/account/addresses?add=1";

type Delivery =
  // The saved addresses, one of them the default
  | { kind: "picker"; addresses: PickerAddress[] }
  // No default address, or not signed in: a link to add one (through sign-in when signed out)
  | { kind: "add"; href: string }
  // Signed in, but the addresses can't be looked up because the database is down
  | { kind: "unknown" };

// From the same cached lookup of the customer as the account menu
async function delivery(): Promise<Delivery> {
  try {
    const user = await getCurrentUser();
    if (!user) return { kind: "add", href: loginPathFor(ADD_ADDRESS_PATH) };
    if (!user.addresses.some((address) => address.isDefault)) return { kind: "add", href: ADD_ADDRESS_PATH };
    return {
      kind: "picker",
      // Only what the picker shows
      addresses: user.addresses.map((address) => ({
        id: String(address._id),
        fullName: address.fullName,
        line1: address.line1,
        city: address.city,
        pincode: address.pincode,
        isDefault: Boolean(address.isDefault),
      })),
    };
  } catch (error) {
    if (!isDatabaseUnavailable(error)) throw error;
    return { kind: "unknown" };
  }
}

// Where orders go: the default address with a list to pick another, or a link to add one
export async function DeliveryLocation({ variant }: { variant: DeliveryVariant }) {
  const to = await delivery();
  if (to.kind === "picker") {
    return (
      <DeliveryPicker
        variant={variant}
        addresses={to.addresses}
        canAdd={to.addresses.length < MAX_ADDRESSES}
      />
    );
  }
  const [href, main] = to.kind === "add" ? [to.href, "Add address"] : ["/account/addresses", "Your address"];
  return (
    <Link href={href} className={deliveryBoxClass[variant]}>
      <DeliveryLabel variant={variant} top="Delivering to" main={main} />
    </Link>
  );
}

const skeletonClass = "block rounded bg-primary/10 motion-safe:animate-pulse";

// A placeholder the same size, for the moment before the address arrives
export function DeliveryLocationSkeleton({ variant }: { variant: DeliveryVariant }) {
  if (variant === "top-row") {
    return (
      <span aria-hidden="true" className="flex items-center gap-1 py-1.5 pr-2 pl-1">
        <MapPin className="size-5 shrink-0 text-brand/40" />
        <span>
          <span className={`${skeletonClass} h-3 w-20`} />
          <span className={`${skeletonClass} mt-1.5 h-3.5 w-28`} />
        </span>
      </span>
    );
  }
  return (
    <span aria-hidden="true" className="flex h-9 items-center gap-1.5 bg-primary/5 px-4">
      <MapPin className="size-4 shrink-0 text-brand/40" />
      <span className={`${skeletonClass} h-3.5 w-48`} />
    </span>
  );
}
