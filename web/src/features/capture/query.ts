import { useQuery } from "@tanstack/react-query";
import { useApi } from "@/data/api.tsx";

// Whether the link still accepts a video, asked once when the page opens.
export function useLinkState(token: string) {
  const { capture } = useApi();
  return useQuery({
    queryKey: ["capture", token],
    queryFn: () => capture.linkState(token),
    staleTime: Infinity,
    gcTime: 0,
  });
}
