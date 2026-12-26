import { drizzle } from "drizzle-orm/d1";

export function createDb(binding: D1Database) {
  return drizzle(binding);
}

export type Database = ReturnType<typeof createDb>;

export async function healthy(db: Database) {
  await db.$client.prepare("SELECT 1").run();
}
