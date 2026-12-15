import { useApi } from "@/data/api.tsx";
import { readKey } from "./key.ts";
import { useSetSignedIn } from "./query.ts";

export type LoginFailure = "empty" | "malformed" | "rejected" | "offline";

// Checks the pasted text, then asks the Worker for a session.
export function useLogin() {
  const { session } = useApi();
  const setSignedIn = useSetSignedIn();
  return async (input: string): Promise<LoginFailure | null> => {
    const key = readKey(input);
    if (!key.ok) {
      return key.error;
    }
    try {
      const result = await session.login(key.value);
      if (!result.ok) {
        return result.error;
      }
    } catch {
      return "offline";
    }
    setSignedIn(true);
    return null;
  };
}

export function useLogout() {
  const { session } = useApi();
  const setSignedIn = useSetSignedIn();
  return async () => {
    await session.logout();
    setSignedIn(false);
  };
}
