export function lookupOwner(db: D1Database, digest: string) {
  return db
    .prepare("SELECT owner FROM invitations WHERE digest=?")
    .bind(digest)
    .first<string>("owner");
}
export async function healthy(db: D1Database) {
  return (await db.prepare("SELECT 1 AS ok").first("ok")) === 1;
}
