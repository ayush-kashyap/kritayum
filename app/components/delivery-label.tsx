import { ChevronDown, MapPin } from "lucide-react";

// In the header's top row beside the icons from tablet width, or a strip under the search box on phones
export type DeliveryVariant = "top-row" | "strip";

// The look of "Delivering to" in each place, shared by the plain link and the address picker's button
export const deliveryBoxClass: Record<DeliveryVariant, string> = {
  "top-row": "flex min-w-0 cursor-pointer items-center gap-1 rounded-lg py-1.5 pr-2 pl-1 text-left hover:bg-primary/5",
  strip: "flex h-9 w-full cursor-pointer items-center gap-1.5 bg-primary/5 px-4 text-left text-sm hover:bg-primary/10",
};

// "Delivering to …" over the place, or on one line in the strip. The arrow marks the picker.
export function DeliveryLabel({ variant, top, main, arrow = false }: {
  variant: DeliveryVariant;
  top: string;
  main: string;
  arrow?: boolean;
}) {
  const arrowIcon = arrow && <ChevronDown className="size-4 shrink-0" aria-hidden="true" />;
  if (variant === "top-row") {
    return (
      <>
        <MapPin className="size-5 shrink-0 text-brand" aria-hidden="true" />
        <span className="min-w-0 leading-tight">
          <span className="block truncate text-xs text-muted-foreground">{top}</span>{" "}
          <span className="flex items-center gap-0.5">
            <span className="truncate text-sm font-bold">{main}</span>
            {arrowIcon}
          </span>
        </span>
      </>
    );
  }
  return (
    <>
      <MapPin className="size-4 shrink-0 text-brand" aria-hidden="true" />
      {/* A long name is cut short before the place is */}
      <span className="flex min-w-0 items-center gap-1">
        <span className="min-w-0 truncate text-muted-foreground">{top}</span>{" "}
        <span className="max-w-[70%] shrink-0 truncate font-bold">{main}</span>
        {arrowIcon}
      </span>
    </>
  );
}
