import { Miniflare, convertV4MiniflareOptions } from "miniflare";
export const databaseId = "79f97450-7cea-4b31-9721-43ca7fb31830";
export async function withLocalDatabase(run: (db: D1Database) => Promise<void>) {
  const mf = new Miniflare({
    ...convertV4MiniflareOptions({
      modules: true,
      script: "export default {};",
      compatibilityDate: "2026-12-08",
      d1Databases: { DB: databaseId },
    }),
    resourcePersistencePath: ".cloudflare/state/v3",
  });
  try {
    const db = await mf.getD1Database("DB");
    await run(db);
  } finally {
    await mf.dispose();
  }
}
