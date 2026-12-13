import type { Database } from "./client.ts";
export function lookupOwner(db: Database, digest: string) {
  return db.$client
    .prepare("SELECT owner FROM invitations WHERE digest=?")
    .bind(digest)
    .first<string>("owner");
}
export async function healthy(db: Database) {
  return (await db.$client.prepare("SELECT 1 AS ok").first("ok")) === 1;
}
