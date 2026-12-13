import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { ENVIRONMENTS } from "../environments.ts";

// Local development uses the production config, so its D1 ID names the local database.
const databaseId = ENVIRONMENTS.production.database.id;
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
