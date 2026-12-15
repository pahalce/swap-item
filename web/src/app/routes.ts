// The paths the Worker serves the app on (`shell` in src/index.ts).
export const routes = {
  catalog: "/items",
  inventory: "/items/mine",
  watch: "/items/watch/:id",
  capture: "/capture/:token",
  guide: "/guide",
} as const;
