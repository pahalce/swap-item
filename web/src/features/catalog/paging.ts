// What the catalog shows is in the URL (`?q=…&offset=…`), so a search can be
// bookmarked, shared and stepped through with the browser's back button.
export type CatalogSearch = { query: string; offset: number };

const maxQueryLength = 200;
const maxOffset = 1_000_000;

// Anything the Worker would refuse becomes the first page instead of an error screen.
export function readSearch(search: string): CatalogSearch {
  const params = new URLSearchParams(search);
  const query = (params.get("q") ?? "").trim().slice(0, maxQueryLength);
  const offset = Number(params.get("offset") ?? 0);
  return {
    query,
    offset: Number.isSafeInteger(offset) && offset >= 0 && offset <= maxOffset ? offset : 0,
  };
}

// The first page without a query has the bare path, so it has one canonical URL.
export function writeSearch({ query, offset }: CatalogSearch) {
  const params = new URLSearchParams();
  if (query) {
    params.set("q", query);
  }
  if (offset > 0) {
    params.set("offset", String(offset));
  }
  const search = params.toString();
  return search ? "?" + search : "";
}

export function pageOf(offset: number, limit: number) {
  return Math.floor(offset / limit) + 1;
}

export function offsetOf(page: number, limit: number) {
  return (page - 1) * limit;
}

// The Worker says only whether a next page exists, not how many there are.
export function knownPages(page: number, hasNext: boolean) {
  return hasNext ? page + 1 : page;
}
