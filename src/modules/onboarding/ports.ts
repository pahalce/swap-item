import type { Digest, OwnerId } from "../shared/domain.ts";

export type OnboardingStore = {
  pending: (digest: Digest, now: number) => Promise<boolean>;
  // Consume the invitation and register the key digests for its owner atomically.
  // Return the owner, or null when the invitation is unknown, expired or already used.
  redeem: (digest: Digest, keyDigests: Array<Digest>, now: number) => Promise<OwnerId | null>;
  // Register all the key digests for a new owner atomically.
  register: (owner: OwnerId, keyDigests: Array<Digest>) => Promise<void>;
};
