export const ENVIRONMENTS = {
  production: {
    workerName: "swap-item",
    database: { id: "79f97450-7cea-4b31-9721-43ca7fb31830", name: "swap-item-db" },
  },
  staging: {
    workerName: "swap-item-stg",
    database: { id: "8023eb3b-fe2d-4ca7-b606-79c2f57c68c7", name: "swap-item-stg-db" },
  },
} as const;
