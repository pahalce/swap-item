import { useQuery } from "@tanstack/react-query";
import { useApi } from "@/data/api.tsx";

export function useInventory() {
  const { items } = useApi();
  return useQuery({ queryKey: ["inventory"], queryFn: () => items.inventory() });
}

// The search runs every 15 minutes; asking once a minute keeps the counts current
// without a reload.
export function useReport(enabled: boolean) {
  const { items } = useApi();
  return useQuery({
    queryKey: ["report"],
    queryFn: () => items.report(),
    enabled,
    refetchInterval: 60_000,
  });
}
