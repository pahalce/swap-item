export type OnboardingStore = {
  pending: (digest: string, now: number) => Promise<boolean>;
  // Consume the invitation and register the key digests for its owner atomically.
  // Return false when the invitation is unknown, expired or already used.
  redeem: (digest: string, keyDigests: Array<string>, now: number) => Promise<boolean>;
};
