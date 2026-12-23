import Link from "next/link";
import { Search, SearchX } from "lucide-react";
import { primaryButtonClass, secondaryButtonClass } from "@/app/components/forms/styles";
import StatusPage from "@/app/components/status-page";

// What the shop's 404 says: a search box and the ways back. Shown inside the shop's frame, by
// app/not-found.tsx for addresses that aren't there and (shop)/not-found.tsx for shop pages that
// call notFound(), like a product taken out of the shop.
export default function NotFoundContent() {
  return (
    <StatusPage
      code="404"
      icon={SearchX}
      title="We couldn't find that page"
      actions={
        <>
          <Link href="/" className={primaryButtonClass}>
            Go to the home page
          </Link>
          <Link href="/help" className={secondaryButtonClass}>
            Get help
          </Link>
        </>
      }
    >
      <p>It may have moved or been taken down, or the link may have a typo. Try searching the shop instead.</p>
      <form action="/search" role="search" className="mx-auto flex w-full max-w-sm gap-2 pt-4">
        <label htmlFor="not-found-search" className="sr-only">
          Search the shop
        </label>
        <input
          id="not-found-search"
          name="q"
          type="search"
          required
          placeholder="Search the shop"
          className="h-12 min-w-0 flex-1 rounded-xl border border-primary/50 bg-transparent px-4 text-base text-foreground placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-ring/60 focus:outline-none"
        />
        <button
          type="submit"
          className="flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-primary/50 text-brand hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <Search className="size-5" aria-hidden="true" />
          <span className="sr-only">Search</span>
        </button>
      </form>
    </StatusPage>
  );
}
