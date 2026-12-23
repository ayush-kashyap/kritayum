// How a search is read and matched. Import-free, so it can be tested on its own and used anywhere.

export const MAX_QUERY_LENGTH = 100;
const MAX_TERMS = 8;

export const SEARCH_SORTS = ["relevance", "newest", "price-asc", "price-desc", "discount"] as const;
export type SearchSort = (typeof SEARCH_SORTS)[number];
export const isSearchSort = (value: unknown): value is SearchSort => typeof value === "string" && (SEARCH_SORTS as readonly string[]).includes(value);

export const SEARCH_SORT_NAMES: Record<SearchSort, string> = {
  relevance: "Best match",
  newest: "Newest",
  "price-asc": "Price: low to high",
  "price-desc": "Price: high to low",
  discount: "Biggest discount",
};

// Words that don't tell products apart
const STOP_WORDS = new Set(["a", "an", "and", "the", "for", "with", "in", "of", "on", "to", "by", "or", "my", "me", "i"]);

// The query as it's searched for: trimmed, one space between words, at most MAX_QUERY_LENGTH long
export function tidyQuery(value: unknown) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, MAX_QUERY_LENGTH) : "";
}

// The words to look for, lower case and without accents. A lone letter joined to a word, as in
// "t-shirt", "t shirt" or "v neck", is kept with it ("tshirt", "vneck"), and plurals are cut to what they share with the
// singular ("shirts" → "shirt", "dresses" → "dress", "accessories" → "accessor"), as words are matched
// from their start.
export function searchTerms(query: string): string[] {
  const words = query
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’`]/g, "")
    // Not "a" or "i", which are words of their own: "a shirt" stays two words
    .replace(/(^|[^a-z0-9])([b-hj-z])[\s-]+(?=[a-z]{2,})/g, "$1$2")
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 1 && !STOP_WORDS.has(word))
    .map(stem);
  // A word that starts another one finds everything the longer one does, so only the longer is kept
  const unique = [...new Set(words)];
  return unique.filter((word) => !unique.some((other) => other !== word && other.startsWith(word))).slice(0, MAX_TERMS);
}

function stem(word: string) {
  if (word.length <= 3) return word;
  if (word.endsWith("ies") && word.length > 5) return word.slice(0, -3);
  if (/(?:ss|x|z|ch|sh)es$/.test(word)) return word.slice(0, -2);
  if (word.endsWith("s") && !word.endsWith("ss") && !word.endsWith("us")) return word.slice(0, -1);
  return word;
}

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// A pattern that finds the term at the start of a word, with any space or hyphen between its letters
// ("tshirt" finds "T-shirt", "t shirt" and "tshirt"). The same in MongoDB and JavaScript.
export function termPattern(term: string) {
  return `(?:^|[^a-z0-9])${[...term].map(escapeRegex).join("[\\s-]?")}`;
}

// The same, matching only a whole word, for scoring exact matches higher
export function wholeWordPattern(term: string) {
  return `${termPattern(term)}(?:[^a-z0-9]|$)`;
}
