"use client";

import { useRouter } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { useId, useTransition } from "react";
import { SEARCH_SORT_NAMES, SEARCH_SORTS, type SearchSort as Sort } from "@/app/lib/search-terms";

// The results' order. Choosing one opens the same search in that order, from the first page.
export default function SearchSort({ sort, hrefFor }: { sort: Sort; hrefFor: Record<Sort, string> }) {
  const router = useRouter();
  const id = useId();
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="shrink-0 text-sm text-muted-foreground">
        Sort by
      </label>
      <div className="relative">
        <select
          id={id}
          value={sort}
          aria-busy={pending}
          onChange={(event) => {
            const next = event.target.value as Sort;
            startTransition(() => router.push(hrefFor[next], { scroll: false }));
          }}
          className="h-10 cursor-pointer appearance-none rounded-full border border-primary/50 bg-card pr-10 pl-4 text-sm font-bold text-brand focus:border-primary focus:ring-2 focus:ring-ring/60 focus:outline-none aria-busy:opacity-60"
        >
          {SEARCH_SORTS.map((option) => (
            <option key={option} value={option}>
              {SEARCH_SORT_NAMES[option]}
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-brand" aria-hidden="true" />
      </div>
    </div>
  );
}
