import { err, ok } from "@/shared/lib/result.ts";
import type { Result } from "@/shared/lib/result.ts";

// People paste either the Muse key (64 hex characters) or the ChatGPT connection URL,
// which ends with `/mcp/<key>`. Catching a wrong paste here saves a round trip; the
// Worker still decides whether the key is valid.
export function readKey(input: string): Result<string, "empty" | "malformed"> {
  const value = input.trim();
  if (value === "") {
    return err("empty");
  }
  return /^(?:https?:\/\/\S+\/mcp\/)?[a-f0-9]{64}$/u.test(value) ? ok(value) : err("malformed");
}
