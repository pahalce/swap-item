import { is } from "valibot";
import type { Digest, OwnerId } from "../shared/domain.ts";
import { secret } from "./domain.ts";
import type { OnboardingStore } from "./ports.ts";

export function onboardingActions(
  store: OnboardingStore,
  hash: (text: string) => Promise<Digest>,
  generateKey: () => string,
  generateId: () => OwnerId,
  now: () => number,
) {
  // Keys are returned only once; the store keeps their digests.
  async function issueKeys() {
    const keys = { chatgpt: generateKey(), muse: generateKey() };
    return { keys, digests: await Promise.all([hash(keys.chatgpt), hash(keys.muse)]) };
  }
  return {
    async pending(code: string) {
      return is(secret, code) && store.pending(await hash(code), now());
    },
    async redeem(code: string) {
      if (!is(secret, code)) {
        return null;
      }
      const { keys, digests } = await issueKeys();
      const owner = await store.redeem(await hash(code), digests, now());
      return owner ? { owner, ...keys } : null;
    },
    // Anyone may start without an invitation.
    async signUp() {
      const owner = generateId();
      const { keys, digests } = await issueKeys();
      await store.register(owner, digests);
      return { owner, ...keys };
    },
  };
}
