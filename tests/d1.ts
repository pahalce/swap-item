import { createDb } from "../src/adapters/outbound/d1/client.ts";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import { afterAll, beforeAll, beforeEach } from "vite-plus/test";

import { connectD1, D1_WORKER } from "./d1-client.ts";

const migrations = readMigrationFiles({ migrationsFolder: "./migrations" }).map(({ sql }) => sql);

/**
 * テストファイルごとにインメモリのD1（Miniflare）を起動し、各テストの前に空のスキーマへ戻す。
 * 永続化しないため、worktreeやテストworkerの間で状態を共有しない。
 */
export function setupTestD1() {
  let miniflare: Miniflare | undefined;
  let photos: Awaited<ReturnType<Miniflare["getR2Bucket"]>>;
  let connection: ReturnType<typeof connectD1> | undefined;
  let database: D1Database;

  beforeAll(async () => {
    miniflare = new Miniflare(
      convertV4MiniflareOptions({
        modules: true,
        script: D1_WORKER,
        r2Buckets: ["PHOTOS"],
        d1Databases: { DB: "test" },
      }),
    );
    photos = await miniflare.getR2Bucket("PHOTOS");
    connection = connectD1((await miniflare.ready).href);
    database = connection.database;
  });

  beforeEach(async () => {
    await resetDatabase(database);
  });

  afterAll(async () => {
    connection?.close();
    await miniflare?.dispose();
  });

  return {
    get photos() {
      return photos;
    },
    get client() {
      return createDb(database);
    },
    get db() {
      return database;
    },
    async rewindTo(applied: number) {
      await resetDatabase(database, applied);
      return {
        async migrate() {
          await applyMigrations(database, migrations.slice(applied));
        },
      };
    },
  };
}

async function applyMigrations(database: D1Database, pending: Array<Array<string>>) {
  for (const statements of pending) {
    await database.batch(statements.map((sql) => database.prepare(sql)));
  }
}

async function resetDatabase(database: D1Database, applied = migrations.length): Promise<void> {
  const { results } = await database
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'",
    )
    .all<{ name: string }>();
  await database.batch([
    database.prepare("PRAGMA defer_foreign_keys = ON"),
    ...results.map(({ name }) => database.prepare(`DROP TABLE "${name.replaceAll('"', '""')}"`)),
    ...migrations
      .slice(0, applied)
      .flat()
      .map((sql) => database.prepare(sql)),
  ]);
}
