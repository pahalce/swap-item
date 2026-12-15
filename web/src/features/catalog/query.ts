import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useApi } from "@/data/api.tsx";
import type { CatalogSearch } from "./paging.ts";

// The previous page stays on screen while the next one loads, so the grid does not
// collapse into placeholders on every step.
export function useCatalog({ query, offset }: CatalogSearch) {
  const { items } = useApi();
  return useQuery({
    queryKey: ["catalog", query, offset],
    queryFn: () => items.catalog(query, offset),
    placeholderData: keepPreviousData,
  });
}
