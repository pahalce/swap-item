import { parse } from "valibot";
import { ownerId } from "../../../modules/shared/domain.ts";
import type { Digest } from "../../../modules/shared/domain.ts";
import type { Database } from "./client.ts";
const owner = (value: string | null) => (value === null ? null : parse(ownerId, value));

export async function lookupOwner(db: Database, key: Digest) {
  return owner(
    await db.$client
      .prepare("SELECT owner FROM invitations WHERE digest=?")
      .bind(key)
      .first<string>("owner"),
  );
}
export async function healthy(db: Database) {
  return (await db.$client.prepare("SELECT 1 AS ok").first("ok")) === 1;
}

export async function startSession(
  db: Database,
  {
    key,
    session,
    now,
    expiresAt,
  }: { key: Digest; session: Digest; now: number; expiresAt: number },
) {
  const client = db.$client;
  const [result] = await client.batch([
    client
      .prepare(
        "INSERT INTO item_sessions(digest,invitation,expires_at) SELECT ?,digest,? FROM invitations WHERE digest=?",
      )
      .bind(session, expiresAt, key),
    client.prepare("DELETE FROM item_sessions WHERE expires_at<=?").bind(now),
  ]);
  return result?.meta.changes === 1;
}

export async function sessionOwner(db: Database, session: Digest, now: number) {
  return owner(
    await db.$client
      .prepare(`SELECT i.owner FROM item_sessions s JOIN invitations i ON i.digest=s.invitation
    WHERE s.digest=? AND s.expires_at>?`)
      .bind(session, now)
      .first<string>("owner"),
  );
}

export async function endSession(db: Database, session: Digest) {
  await db.$client.prepare("DELETE FROM item_sessions WHERE digest=?").bind(session).run();
}
