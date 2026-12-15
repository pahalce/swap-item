import { useQuery } from "@tanstack/react-query";
import { useApi } from "@/data/api.tsx";

export function useWatch(id: string) {
  const { items } = useApi();
  return useQuery({ queryKey: ["watch", id], queryFn: () => items.watch(id) });
}
