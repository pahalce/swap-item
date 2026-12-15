// Deployed environments, shared by cloudflare.config.ts and the scripts.
// The D1 IDs are also used by the migrations in .github/workflows.
export const ENVIRONMENTS = {
  production: {
    workerName: "swap-item",
    origin: "https://swap-item.peaceee-programming.workers.dev",
    database: { id: "79f97450-7cea-4b31-9721-43ca7fb31830", name: "swap-item-db" },
    photosBucket: "swap-item-photos",
  },
  staging: {
    workerName: "swap-item-stg",
    origin: "https://swap-item-stg.peaceee-programming.workers.dev",
    database: { id: "8023eb3b-fe2d-4ca7-b606-79c2f57c68c7", name: "swap-item-stg-db" },
    photosBucket: "swap-item-stg-photos",
  },
} as const;
