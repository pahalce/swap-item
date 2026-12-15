import { useLocation, useSearch } from "wouter";
import { CatalogView } from "./CatalogView.tsx";
import type { CatalogState } from "./CatalogView.tsx";
import { readSearch, writeSearch } from "./paging.ts";
import type { CatalogSearch } from "./paging.ts";
import { useCatalog } from "./query.ts";

// The shell: reads the search from the URL, asks for that page, and writes the next
// search back to the URL. Everything it shows is decided by CatalogView.
export function CatalogPage({ path }: { path: string }) {
  const search = readSearch(useSearch());
  const [, navigate] = useLocation();
  const catalog = useCatalog(search);
  const hrefOf = (next: CatalogSearch) => path + writeSearch(next);

  let state: CatalogState = { status: "loading" };
  if (catalog.isError) {
    state = { status: "failed", retry: () => void catalog.refetch() };
  } else if (catalog.data?.ok) {
    const { items, limit, hasNext } = catalog.data.value;
    state = { status: "ready", items, limit, hasNext, stale: catalog.isPlaceholderData };
  }

  return (
    <>
      <title>みんなの商品 | swap-item</title>
      <CatalogView
        search={search}
        state={state}
        hrefOf={hrefOf}
        onSearch={(next) => {
          navigate(hrefOf(next));
          window.scrollTo({ top: 0 });
        }}
      />
    </>
  );
}
