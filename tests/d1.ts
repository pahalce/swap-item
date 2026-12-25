import { createDb } from "../src/adapters/outbound/d1/client.ts";
import type { Database } from "../src/adapters/outbound/d1/client.ts";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import { afterAll, beforeAll, beforeEach } from "vite-plus/test";

import { connectD1, D1_WORKER } from "./d1-client.ts";

const migrations = readMigrationFiles({ migrationsFolder: "./migrations" }).flatMap(
  ({ sql }) => sql,
);

/**
 * テストファイルごとにインメモリのD1（Miniflare）を起動し、各テストの前に空のスキーマへ戻す。
 * 永続化しないため、worktreeやテストworkerの間で状態を共有しない。
 */
export function setupTestD1(): {
  readonly photos: Awaited<ReturnType<Miniflare["getR2Bucket"]>>;
  readonly db: D1Database;
  readonly client: Database;
} {
  let miniflare: Miniflare | undefined;
  let photos: Awaited<ReturnType<Miniflare["getR2Bucket"]>> | undefined;
  let connection: ReturnType<typeof connectD1> | undefined;

  beforeAll(async () => {
    miniflare = new Miniflare(
      convertV4MiniflareOptions({
        modules: true,
        script: D1_WORKER,
        compatibilityDate: "2026-12-08",
        r2Buckets: ["PHOTOS"],
        d1Databases: { DB: "test" },
      }),
    );
    photos = await miniflare.getR2Bucket("PHOTOS");
    connection = connectD1((await miniflare.ready).href);
  });

  beforeEach(async () => {
    if (connection === undefined) {
      throw new Error("Test D1 has not started");
    }
    await resetDatabase(connection.database);
  });

  afterAll(async () => {
    connection?.close();
    await miniflare?.dispose();
  });

  return {
    get photos() {
      if (!photos) {
        throw new Error("R2 has not started");
      }
      return photos;
    },
    get client() {
      return createDb(this.db);
    },
    get db() {
      if (connection === undefined) {
        throw new Error("Test D1 has not started");
      }
      return connection.database;
    },
  };
}

async function resetDatabase(database: D1Database): Promise<void> {
  const { results } = await database
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'",
    )
    .all<{ name: string }>();
  await database.batch([
    database.prepare("PRAGMA defer_foreign_keys = ON"),
    ...results.map(({ name }) => database.prepare(`DROP TABLE "${name.replaceAll('"', '""')}"`)),
    ...migrations.map((sql) => database.prepare(sql)),
  ]);
}
