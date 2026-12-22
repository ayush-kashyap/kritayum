import type { Metadata } from "next";
import { Suspense } from "react";

export const metadata: Metadata = {
  title: "Search | Kritayum",
  // Search results change all the time, so they're kept out of search engines
  robots: { index: false },
};

const headingClass = "text-3xl font-semibold wrap-break-word text-foreground";

// What was searched for, from /search?q=… as the header's search box sends it
async function SearchHeading({ searchParams }: Pick<PageProps<"/search">, "searchParams">) {
  const { q } = await searchParams;
  const query = typeof q === "string" ? q.trim() : "";
  return <h1 className={headingClass}>{query ? `Results for “${query}”` : "Search"}</h1>;
}

export default function SearchPage({ searchParams }: PageProps<"/search">) {
  return (
    <main className="px-4 py-10">
      <Suspense fallback={<h1 className={headingClass}>Search</h1>}>
        <SearchHeading searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
