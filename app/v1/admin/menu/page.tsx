import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading, PageHeading, Skeleton } from "@/app/(shop)/account/account-ui";
import { loadAdmin } from "@/app/lib/admin";
import { readAdminMenu } from "@/app/lib/admin-categories";
import { adminMenuPath } from "@/app/lib/admin-links";
import { isDatabaseUnavailable } from "@/app/lib/db";
import { AdminUnavailable } from "../admin-ui";
import MenuEditor from "./menu-editor";

export const metadata: Metadata = { title: "Menu" };

// The heading shows at once; the menu loads in behind it
export const instant = true;

async function readMenu() {
  try {
    return await readAdminMenu();
  } catch (error) {
    if (isDatabaseUnavailable(error)) return null;
    throw error;
  }
}

async function Menu({ searchParams }: { searchParams: PageProps<"/v1/admin/menu">["searchParams"] }) {
  // ?path=/women/western-wear opens that category, as the Edit buttons in the shop do
  const { path } = await searchParams;
  const focusPath = typeof path === "string" && path.startsWith("/") ? path : null;
  const admin = await loadAdmin("menu", adminMenuPath(focusPath ?? undefined));
  const menu = admin && (await readMenu());
  if (!menu) return <AdminUnavailable />;
  return <MenuEditor menu={menu} focusPath={focusPath} />;
}

export default function AdminMenuPage({ searchParams }: PageProps<"/v1/admin/menu">) {
  return (
    <>
      <PageHeading
        title="Menu"
        description="The categories in the shop's menu. They also make the category pages, the home page's tiles and the footer's links."
      />
      <div className="mt-8">
        <Suspense
          fallback={
            <Loading label="Loading the menu…">
              <div className="space-y-3">
                {Array.from({ length: 6 }, (_, index) => (
                  <Skeleton key={index} className="h-16 w-full" />
                ))}
              </div>
            </Loading>
          }
        >
          <Menu searchParams={searchParams} />
        </Suspense>
      </div>
    </>
  );
}
