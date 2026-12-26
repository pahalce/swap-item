import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { ENVIRONMENTS } from "../environments.ts";

const localDevelopmentConfig = ENVIRONMENTS.production;
export async function withLocalDatabase(run: (db: D1Database) => Promise<void>) {
  const mf = new Miniflare({
    ...convertV4MiniflareOptions({
      modules: true,
      script: "export default {};",
      d1Databases: { DB: localDevelopmentConfig.database.id },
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
