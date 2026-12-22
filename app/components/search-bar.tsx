"use client";

import Form from "next/form";
import { usePathname, useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { useId, useRef, type FormEvent } from "react";

export const SEARCH_PATH = "/search";

// The search box in the header. Searching goes to /search?q=… without a full page load.
export function SearchForm({ query = "", className = "" }: { query?: string; className?: string }) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  // A search for nothing goes nowhere; the cursor stays in the box
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    const input = inputRef.current;
    if (input && input.value.trim() === "") {
      event.preventDefault();
      input.value = "";
      input.focus();
    }
  }

  return (
    <Form action={SEARCH_PATH} role="search" className={`relative ${className}`} onSubmit={onSubmit}>
      <label htmlFor={id} className="sr-only">
        Search Kritayum
      </label>
      <input
        ref={inputRef}
        // Starts again from what the page searched for when that changes, as after going back
        key={query}
        id={id}
        type="search"
        name="q"
        defaultValue={query}
        placeholder="Search Kritayum"
        enterKeyHint="search"
        maxLength={100}
        className="h-10 w-full rounded-full border border-primary/50 bg-card pr-12 pl-4 text-base text-foreground placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-ring/60 focus:outline-none"
      />
      <button
        type="submit"
        aria-label="Search"
        className="absolute inset-y-0 right-0 flex w-11 cursor-pointer items-center justify-center rounded-r-full text-brand hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <Search className="size-5" aria-hidden="true" />
      </button>
    </Form>
  );
}

// On the search page, the box keeps what was searched for
export default function SearchBar({ className = "" }: { className?: string }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const query = pathname === SEARCH_PATH ? (searchParams.get("q") ?? "") : "";
  return <SearchForm query={query} className={className} />;
}
