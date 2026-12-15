import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useApi } from "@/data/api.tsx";

const sessionKey = ["session"] as const;

// undefined while the first answer is on its way.
export function useSignedIn(): boolean | undefined {
  const { session } = useApi();
  return useQuery({ queryKey: sessionKey, queryFn: () => session.signedIn(), staleTime: Infinity })
    .data;
}

// Records a change of session without asking the Worker again, and drops everything
// that was read for the previous session so the next person never sees it.
export function useSetSignedIn() {
  const client = useQueryClient();
  return (signedIn: boolean) => {
    client.removeQueries({ predicate: (query) => query.queryKey[0] !== sessionKey[0] });
    client.setQueryData(sessionKey, signedIn);
  };
}
