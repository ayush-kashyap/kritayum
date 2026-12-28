import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeftRight, Ban, Banknote, ChevronRight, Truck, Undo2 } from "lucide-react";
import { AdminEditLink } from "@/app/components/admin-edit";
import FormattedDescription from "@/app/components/formatted-description";
import JsonLd from "@/app/components/json-ld";
import ProductCard from "@/app/components/product-card";
import { formatRupees } from "@/app/lib/cart-rules";
import { getCategoryTree } from "@/app/lib/categories";
import { findCategory, type MenuCategory } from "@/app/lib/category-tree";
import { adminProductPath } from "@/app/lib/admin-links";
import { descriptionText } from "@/app/lib/description-format";
import { SPEC_FIELDS, SPECS, suggestedGender } from "@/app/lib/product-specs";
import { percentOff, returnSummary, type ProductPageView, type ProductReturns } from "@/app/lib/product-view";
import { getProductPage, getRelatedProducts, productSlugsToPrebuild } from "@/app/lib/products";
import { absoluteUrl, breadcrumbJsonLd, OPEN_GRAPH } from "@/app/lib/seo";
import { soldOut } from "@/app/lib/stock";
import { Loading, Skeleton } from "../../account/account-ui";
import RetryButton from "../../account/retry-button";
import AddToBag from "./add-to-bag";
import ProductGallery from "./product-gallery";

// A product's own page, at /product/its-slug: its photos, price, sizes and details, with a way to
// put it in the bag. Hidden and deleted products have no page.

// The page's frame shows at once; the product loads in behind it
export const instant = true;

type Params = PageProps<"/product/[slug]">["params"];

// Cache Components needs at least one page to build. No slug can be "_", so with no products yet
// that page is "not found" without asking the database.
const NO_PRODUCT_SLUG = "_";

// The newest products' pages are built ahead of time. Others, and ones added later, are built on
// their first visit and kept from then on.
export async function generateStaticParams() {
  const slugs = await productSlugsToPrebuild();
  return slugs.length > 0 ? slugs.map((slug) => ({ slug })) : [{ slug: NO_PRODUCT_SLUG }];
}

// A product page's address
const productPath = (slug: string) => `/product/${slug}`;

// For search results and link previews: the description's start without its formatting, or a plain
// line when there's none
function summary(product: ProductPageView) {
  const text = descriptionText(product.description).replace(/\s+/g, " ").trim();
  if (text) return text.length > 160 ? `${text.slice(0, 157).trimEnd()}…` : text;
  const colour = product.colour ? ` in ${product.colour}` : "";
  return `Buy ${product.name}${colour} online in India at Kritayum for ${formatRupees(product.price)}.`;
}

export async function generateMetadata({ params }: PageProps<"/product/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const page = await getProductPage(slug);
  // The "try again" message isn't the product's page, so search engines shouldn't keep it
  if (page.status === "database-down") return { robots: { index: false } };
  if (page.status !== "ok") return {};
  const { product } = page;
  // "Chikankari Cotton Kurta – Ivory | Kritayum"
  const title = `${product.name}${product.colour ? ` – ${product.colour}` : ""} | Kritayum`;
  const description = summary(product);
  return {
    title,
    description,
    alternates: { canonical: productPath(product.slug) },
    // Its first photo, or the shop's picture when it has none
    openGraph: { ...OPEN_GRAPH, title, description, ...(product.photos.length > 0 ? { images: product.photos.slice(0, 1) } : {}) },
  };
}

// What search engines read about the product, such as its price for Google Shopping results
function productJsonLd(product: ProductPageView) {
  const gender = suggestedGender(product.gender);
  const url = absoluteUrl(productPath(product.slug));
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    url,
    sku: product.id,
    ...(product.description ? { description: descriptionText(product.description) } : {}),
    ...(product.photos.length > 0 ? { image: product.photos } : {}),
    ...(product.colour ? { color: product.colour } : {}),
    ...(product.fabric ? { material: product.fabric } : {}),
    ...(product.pattern ? { pattern: product.pattern } : {}),
    ...(gender ? { audience: { "@type": "PeopleAudience", suggestedGender: gender } } : {}),
    brand: { "@type": "Brand", name: "Kritayum" },
    countryOfOrigin: { "@type": "Country", name: product.countryOfOrigin },
    offers: {
      "@type": "Offer",
      url,
      price: product.price,
      priceCurrency: "INR",
      availability: soldOut(product.stock) ? "https://schema.org/OutOfStock" : "https://schema.org/InStock",
      itemCondition: "https://schema.org/NewCondition",
      ...(product.returns ? { hasMerchantReturnPolicy: returnPolicyJsonLd(product.returns) } : {}),
    },
  };
}

// The return policy in schema.org's terms, which Google shows beside the price
function returnPolicyJsonLd({ policy, days }: ProductReturns) {
  const base = { "@type": "MerchantReturnPolicy", applicableCountry: "IN" };
  if (policy === "none") return { ...base, returnPolicyCategory: "https://schema.org/MerchantReturnNotPermitted" };
  return {
    ...base,
    returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
    merchantReturnDays: days,
    ...(policy === "exchange" ? { refundType: "https://schema.org/ExchangeRefund" } : {}),
  };
}

function Breadcrumb({ trail, name }: { trail: MenuCategory[]; name: string }) {
  return (
    // Wraps rather than pushing aside the Edit button admins see beside it
    <nav aria-label="Breadcrumb" className="min-w-0">
      <ol className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
        <li>
          <Link href="/" className="hover:text-brand hover:underline">
            Home
          </Link>
        </li>
        {trail.map((step) => (
          <li key={step.path} className="flex items-center gap-1">
            <ChevronRight className="size-3.5" aria-hidden="true" />
            <Link href={step.path} className="hover:text-brand hover:underline">
              {step.name}
            </Link>
          </li>
        ))}
        <li className="flex min-w-0 items-center gap-1">
          <ChevronRight className="size-3.5 shrink-0" aria-hidden="true" />
          <span aria-current="page" className="truncate">
            {name}
          </span>
        </li>
      </ol>
    </nav>
  );
}

function Price({ price, mrp, shippingFee }: { price: number; mrp: number; shippingFee: number }) {
  const off = percentOff(price, mrp);
  return (
    <div className="mt-4">
      <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-3xl font-bold text-foreground">{formatRupees(price)}</span>
        {off > 0 && (
          <>
            <span className="text-lg text-muted-foreground">
              MRP <s>{formatRupees(mrp)}</s>
            </span>
            <span className="text-lg font-bold text-destructive">{off}% off</span>
          </>
        )}
      </p>
      {/* Indian law asks shops to show the MRP, inclusive of all taxes */}
      <p className="mt-1 text-sm text-muted-foreground">
        {off > 0 ? "Inclusive of all taxes" : "MRP, inclusive of all taxes"}
        {" · "}
        {shippingFee > 0 ? `${formatRupees(shippingFee)} shipping` : "Free shipping"}
      </p>
    </div>
  );
}

const RETURN_ICONS = { return: Undo2, exchange: ArrowLeftRight, none: Ban };

// What the shop promises for this order, a card each: shipping, payment and the product's own return
// policy. Products added before return policies have no returns card until one is chosen for them.
// Keep in step with the cart's rules (shippingFor in cart-rules.ts) and the home page's offers.
function DeliveryPromises({ shippingFee, returns }: { shippingFee: number; returns: ProductReturns | null }) {
  const cards = [
    shippingFee > 0
      ? { icon: Truck, title: `${formatRupees(shippingFee)} shipping`, text: "Once per order, however many you buy. Free on your first order." }
      : { icon: Truck, title: "Free shipping", text: "No shipping fee on this product." },
    { icon: Banknote, title: "Cash on delivery", text: "Available across India." },
    ...(returns ? [{ icon: RETURN_ICONS[returns.policy], ...returnSummary(returns) }] : []),
  ];
  return (
    // Side by side where the column has room for them, one under another where it doesn't
    <div className="@container mt-8">
      <ul
        aria-label="Shipping, payment and returns"
        className={`grid grid-cols-1 gap-3 ${cards.length === 3 ? "@md:grid-cols-3" : "@md:grid-cols-2"}`}
      >
        {cards.map(({ icon: Icon, title, text }) => (
          <li
            key={title}
            className="flex items-start gap-3 rounded-2xl border bg-card p-4 @md:flex-col @md:items-center @md:text-center"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-brand">
              <Icon className="size-5" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block font-bold text-foreground">{title}</span>
              <span className="mt-0.5 block text-sm text-muted-foreground">{text}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-muted-foreground">
        More about{" "}
        <Link href="/policies/shipping" className="font-bold text-brand underline-offset-4 hover:underline">
          shipping
        </Link>{" "}
        and{" "}
        <Link href="/policies/returns" className="font-bold text-brand underline-offset-4 hover:underline">
          returns
        </Link>
        .
      </p>
    </div>
  );
}

function ProductDetailsList({ product }: { product: ProductPageView }) {
  const filled = (rows: [string, string | null][]) => rows.filter((row): row is [string, string] => Boolean(row[1]));
  // The specifications, two to a row, in the order shoppers expect them; empty ones are left out
  const specs = filled([
    [SPECS.productType.label, product.productType],
    ["Colour", product.colour],
    ...SPEC_FIELDS.filter((field) => field !== "productType").map((field): [string, string] => [SPECS[field].label, product[field]]),
    ["Pack of", product.packOf ? String(product.packOf) : null],
    ["Country of origin", product.countryOfOrigin],
  ]);
  // Longer details, across the whole width
  const notes = filled([
    ["Care", product.care],
    // The full policy, with the shop's conditions on a line of their own
    ["Returns", product.returns && [returnSummary(product.returns).text, product.returns.note].filter(Boolean).join("\n")],
  ]);

  return (
    <section aria-labelledby="product-details-heading" className="mt-8">
      <h2 id="product-details-heading" className="text-lg font-bold text-brand">
        Product details
      </h2>
      {product.description && (
        <>
          <FormattedDescription text={product.description} className="mt-3" />
          <h3 className="mt-6 font-bold text-brand">Specifications</h3>
        </>
      )}
      <dl className={`${product.description ? "mt-2" : "mt-4"} grid grid-cols-2 gap-x-6 border-t`}>
        {specs.map(([label, value]) => (
          <div key={label} className="min-w-0 border-b py-3">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="mt-0.5 text-foreground wrap-break-word">{value}</dd>
          </div>
        ))}
        {notes.map(([label, value]) => (
          <div key={label} className="col-span-2 border-b py-3">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="mt-0.5 whitespace-pre-line text-foreground">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

// Grid of 2 columns on phones, 3 on tablets and 4 on wider screens, as ProductCard expects
const gridClass = "grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-5 md:grid-cols-3 lg:grid-cols-4";

async function RelatedProducts({ productId, category }: { productId: string; category: string | null }) {
  const products = await getRelatedProducts(productId, category);
  if (products.length === 0) return null;
  return (
    <section aria-labelledby="related-heading" className="mt-16">
      <h2 id="related-heading" className="text-2xl font-semibold text-brand sm:text-3xl">
        You may also like
      </h2>
      <ul className={`mt-6 ${gridClass}`}>
        {products.map((related) => (
          <li key={related.id}>
            <ProductCard product={related} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function ProductUnavailable() {
  return (
    <>
      <h1 className="sr-only">Product</h1>
      <div
        role="alert"
        className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-destructive/40 bg-destructive/5 p-5"
      >
        <p className="text-destructive">We can&apos;t show this product right now. Please try again in a moment.</p>
        <RetryButton />
      </div>
    </>
  );
}

// Photos on the left and everything else on the right from tablet width; one column on phones.
// The square photo is never taller than the screen below the header (which ends 124px down on
// tablets and 188px down on wide screens, breadcrumb included), so all of it shows without
// scrolling; the details get the width it doesn't use. Otherwise half the width on tablets and 7/12
// on wide screens, and never smaller than 18rem. Wide screens add the thumbnails' 6rem column
// beside the photo when there are several photos (see product-gallery.tsx).
const LAYOUT = "mt-4 grid grid-cols-1 gap-8 lg:gap-12";
const ONE_PHOTO_LAYOUT = `${LAYOUT} md:grid-cols-[minmax(0,min(50%,max(18rem,calc(100svh_-_9.5rem))))_minmax(0,1fr)] lg:grid-cols-[minmax(0,min(58%,max(18rem,calc(100svh_-_13.5rem))))_minmax(0,1fr)]`;
const PHOTOS_LAYOUT = `${LAYOUT} md:grid-cols-[minmax(0,min(50%,max(18rem,calc(100svh_-_9.5rem))))_minmax(0,1fr)] lg:grid-cols-[minmax(0,min(58%,max(24rem,calc(100svh_-_7.5rem))))_minmax(0,1fr)]`;

async function Product({ params }: { params: Params }) {
  const { slug } = await params;
  const [page, categories] = await Promise.all([getProductPage(slug), getCategoryTree()]);
  if (page.status === "not-found") notFound();
  if (page.status === "database-down") return <ProductUnavailable />;
  const { product } = page;
  // Women › Western Wear › Tops. None when the product has no category or its category left the menu.
  const trail = product.category ? (findCategory(categories, product.category)?.trail ?? []) : [];

  return (
    <>
      {/* For search engines: the product with its price, and the breadcrumb */}
      <JsonLd data={productJsonLd(product)} />
      <JsonLd data={breadcrumbJsonLd([...trail, { name: product.name, path: productPath(product.slug) }])} />
      <div className="flex items-start justify-between gap-3">
        <Breadcrumb trail={trail} name={product.name} />
        <AdminEditLink href={adminProductPath(product.id)} label={`Edit ${product.name}`}>
          Edit product
        </AdminEditLink>
      </div>

      <div className={product.photos.length > 1 ? PHOTOS_LAYOUT : ONE_PHOTO_LAYOUT}>
        {/* Side by side, the photos stay in view while the details beside them scroll. The column's
            width is capped to the screen's height, so they always fit. */}
        <div className="min-w-0 md:sticky md:top-below-header md:self-start">
          <ProductGallery photos={product.photos} name={product.name} />
        </div>

        <div className="min-w-0">
          <h1 className="text-2xl font-bold wrap-break-word text-brand sm:text-3xl">{product.name}</h1>
          {product.colour && <p className="mt-1 text-muted-foreground">{product.colour}</p>}
          <Price price={product.price} mrp={product.mrp} shippingFee={product.shippingFee} />

          <div className="mt-6 border-t pt-6">
            {/* A fresh form for each product, so moving between products never keeps another's size */}
            <AddToBag
              key={product.id}
              productId={product.id}
              name={product.name}
              sizes={product.sizes}
              sizeChart={product.sizeChart}
              price={product.price}
              customisation={product.customisation}
              stock={product.stock}
            />
          </div>

          <DeliveryPromises shippingFee={product.shippingFee} returns={product.returns} />
          <ProductDetailsList product={product} />
        </div>
      </div>

      <Suspense>
        <RelatedProducts productId={product.id} category={product.category} />
      </Suspense>
    </>
  );
}

function ProductSkeleton() {
  return (
    <Loading label="Loading the product…">
      <Skeleton className="h-4 w-64 max-w-full" />
      <div className={ONE_PHOTO_LAYOUT}>
        <Skeleton className="aspect-square w-full rounded-2xl" />
        <div>
          <Skeleton className="h-8 w-4/5" />
          <Skeleton className="mt-2 h-5 w-24" />
          <Skeleton className="mt-5 h-9 w-56" />
          <Skeleton className="mt-2 h-4 w-40" />
          <div className="mt-6 border-t pt-6">
            <Skeleton className="h-4 w-12" />
            <div className="mt-2 flex gap-2">
              {[0, 1, 2, 3].map((size) => (
                <Skeleton key={size} className="size-12 rounded-xl" />
              ))}
            </div>
            <Skeleton className="mt-5 h-4 w-20" />
            <Skeleton className="mt-1.5 h-12 w-28 rounded-xl" />
            <Skeleton className="mt-6 h-12 w-full rounded-xl" />
          </div>
          <Skeleton className="mt-8 h-32 w-full rounded-2xl" />
        </div>
      </div>
    </Loading>
  );
}

export default function ProductPage({ params }: PageProps<"/product/[slug]">) {
  return (
    <main className="mx-auto w-full max-w-7xl px-4 pt-4 pb-16 sm:pt-6">
      <Suspense fallback={<ProductSkeleton />}>
        <Product params={params} />
      </Suspense>
    </main>
  );
}
