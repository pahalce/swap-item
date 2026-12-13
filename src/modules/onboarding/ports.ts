export type OnboardingStore = {
  pending: (digest: string, now: number) => Promise<boolean>;
  // Consume the invitation and register the key digests for its owner atomically.
  // Return the owner, or null when the invitation is unknown, expired or already used.
  redeem: (digest: string, keyDigests: Array<string>, now: number) => Promise<string | null>;
  // Register the key digests for a new owner.
  register: (owner: string, keyDigests: Array<string>) => Promise<void>;
};
