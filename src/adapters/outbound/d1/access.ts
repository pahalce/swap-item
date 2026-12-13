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

export async function startSession(
  db: Database,
  key: string,
  digest: string,
  now: number,
  expiresAt: number,
) {
  const client = db.$client;
  const [result] = await client.batch([
    client
      .prepare(
        "INSERT INTO item_sessions(digest,invitation,expires_at) SELECT ?,digest,? FROM invitations WHERE digest=?",
      )
      .bind(digest, expiresAt, key),
    client.prepare("DELETE FROM item_sessions WHERE expires_at<=?").bind(now),
  ]);
  return result?.meta.changes === 1;
}

export function sessionOwner(db: Database, digest: string, now: number) {
  return db.$client
    .prepare(`SELECT i.owner FROM item_sessions s JOIN invitations i ON i.digest=s.invitation
    WHERE s.digest=? AND s.expires_at>?`)
    .bind(digest, now)
    .first<string>("owner");
}

export async function endSession(db: Database, digest: string) {
  await db.$client.prepare("DELETE FROM item_sessions WHERE digest=?").bind(digest).run();
}
