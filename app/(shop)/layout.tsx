import ShopFrame from "@/app/components/shop-frame";

// Shop pages share the site header and footer (see shop-frame.tsx). The sign-in page and the admin
// panel sit outside this group, so they have neither.
export default function ShopLayout({ children }: LayoutProps<"/">) {
  return <ShopFrame>{children}</ShopFrame>;
}
