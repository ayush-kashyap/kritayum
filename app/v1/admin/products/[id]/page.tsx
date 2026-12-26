import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ExternalLink } from "lucide-react";
import { Loading, PageHeading, SectionSkeleton, Skeleton } from "@/app/(shop)/account/account-ui";
import { loadAdmin } from "@/app/lib/admin";
import { findAdminProduct } from "@/app/lib/admin-products";
import { getCategoryTree } from "@/app/lib/categories";
import { isDatabaseUnavailable } from "@/app/lib/db";
import { productPath } from "@/app/lib/product-view";
import { photoUploadsReady } from "@/app/lib/r2";
import { AdminUnavailable, BackLink, formatDate, StatusBadge } from "../../admin-ui";
import DeleteProduct from "../delete-product";
import ProductForm from "../product-form";

export const metadata: Metadata = { title: "Edit product" };

// The back link shows at once; the product loads in behind it
export const instant = true;

async function readProduct(id: string) {
  try {
    return { product: await findAdminProduct(id) };
  } catch (error) {
    if (isDatabaseUnavailable(error)) return null;
    throw error;
  }
}

async function EditProduct({ params }: PageProps<"/v1/admin/products/[id]">) {
  const { id } = await params;
  const admin = await loadAdmin("products", `/v1/admin/products/${id}`);
  const found = admin && (await readProduct(id));
  if (!found) return <AdminUnavailable />;
  const { product } = found;
  if (!product) notFound();

  return (
    <>
      <PageHeading
        title={product.name}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <StatusBadge visible={product.visible} />
            <span>
              Added {formatDate(product.createdAt)} · Updated {formatDate(product.updatedAt)}
            </span>
            {/* Hidden products have no page in the shop. A new tab keeps unsaved changes here. */}
            {product.visible && (
              <a
                href={productPath(product.slug)}
                target="_blank"
                rel="noopener"
                className="inline-flex items-center gap-1 font-bold text-brand underline underline-offset-4 hover:opacity-80"
              >
                View in shop
                <ExternalLink className="size-3.5" aria-hidden="true" />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            )}
          </span>
        }
      />
      <div className="mt-8 space-y-8">
        {/* A fresh form for each product, so moving between products never keeps another's changes */}
        <ProductForm key={product.id} product={product} categories={await getCategoryTree()} canUpload={photoUploadsReady()} />
        <DeleteProduct id={product.id} name={product.name} />
      </div>
    </>
  );
}

export default function EditProductPage(props: PageProps<"/v1/admin/products/[id]">) {
  return (
    <>
      <BackLink href="/v1/admin/products">All products</BackLink>
      <Suspense
        fallback={
          <Loading label="Loading the product…">
            <Skeleton className="h-10 w-80 max-w-full" />
            <Skeleton className="mt-3 h-5 w-64 max-w-full" />
            <div className="mt-8 space-y-6">
              <SectionSkeleton rows={3} />
              <SectionSkeleton rows={2} />
            </div>
          </Loading>
        }
      >
        <EditProduct {...props} />
      </Suspense>
    </>
  );
}
