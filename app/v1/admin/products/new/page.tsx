import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading, PageHeading, SectionSkeleton } from "@/app/(shop)/account/account-ui";
import { loadAdmin } from "@/app/lib/admin";
import { getCategoryTree } from "@/app/lib/categories";
import { photoUploadsReady } from "@/app/lib/r2";
import { AdminUnavailable, BackLink } from "../../admin-ui";
import ProductForm from "../product-form";

export const metadata: Metadata = { title: "Add product" };

export const instant = true;

async function NewProductForm() {
  const admin = await loadAdmin("products", "/v1/admin/products/new");
  if (!admin) return <AdminUnavailable />;
  return <ProductForm categories={await getCategoryTree()} canUpload={photoUploadsReady()} />;
}

export default function NewProductPage() {
  return (
    <>
      <BackLink href="/v1/admin/products">All products</BackLink>
      <PageHeading title="Add product" description="It shows in the shop as soon as you add it, unless you hide it." />
      <div className="mt-8">
        <Suspense
          fallback={
            <Loading label="Loading the form…" className="space-y-6">
              <SectionSkeleton rows={3} />
              <SectionSkeleton rows={2} />
            </Loading>
          }
        >
          <NewProductForm />
        </Suspense>
      </div>
    </>
  );
}
