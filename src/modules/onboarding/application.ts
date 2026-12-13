import { is } from "valibot";
import { secret } from "./domain.ts";
import type { OnboardingStore } from "./ports.ts";

export function onboardingActions(
  store: OnboardingStore,
  hash: (text: string) => Promise<string>,
  generateKey: () => string,
  now: () => number,
) {
  return {
    async pending(code: string) {
      return is(secret, code) && store.pending(await hash(code), now());
    },
    // Keys are returned only here; the store keeps their digests.
    async redeem(code: string) {
      if (!is(secret, code)) {
        return null;
      }
      const keys = { chatgpt: generateKey(), muse: generateKey() };
      const digests = await Promise.all([hash(keys.chatgpt), hash(keys.muse)]);
      return (await store.redeem(await hash(code), digests, now())) ? keys : null;
    },
  };
}
