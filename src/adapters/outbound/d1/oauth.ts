import { looseObject, parse } from "valibot";
import type { Database } from "./client.ts";

type Write = { expirationTtl?: number; expiration?: number; metadata?: unknown };
type List = { prefix?: string; limit?: number; cursor?: string };
type Row = { key: string; metadata: string | null };

// The part of a KV namespace the OAuth library uses, kept in D1. KV may serve an old value
// for a minute, so a disconnected app would keep working and a refresh could read a stale
// token; D1 answers with the last write.
export function d1OauthRecords(db: Database, now: () => number) {
  const sql = (text: string, ...params: Array<string | number | null>) =>
    db.$client.prepare(text).bind(...params);
  const live = "(expires_at IS NULL OR expires_at>?)";
  return {
    async get(key: string, options?: { type: "json" }) {
      const value = await sql(
        `SELECT value FROM oauth_records WHERE key=? AND ${live}`,
        key,
        now(),
      ).first<string>("value");
      return value !== null && options?.type === "json"
        ? parse(looseObject({}), JSON.parse(value))
        : value;
    },
    async put(key: string, value: string, { expirationTtl, expiration, metadata }: Write = {}) {
      const expiresAt = expiration
        ? expiration * 1000
        : expirationTtl
          ? now() + expirationTtl * 1000
          : null;
      await sql(
        `INSERT INTO oauth_records(key,value,metadata,expires_at) VALUES (?,?,?,?)
         ON CONFLICT(key) DO UPDATE SET value=excluded.value,metadata=excluded.metadata,expires_at=excluded.expires_at`,
        key,
        value,
        metadata === undefined ? null : JSON.stringify(metadata),
        expiresAt,
      ).run();
    },
    async delete(key: string) {
      await sql("DELETE FROM oauth_records WHERE key=?", key).run();
    },
    async list({ prefix = "", limit = 1000, cursor = "" }: List = {}) {
      const { results } = await sql(
        `SELECT key,metadata FROM oauth_records
         WHERE key>=? AND key<? AND key>? AND ${live} ORDER BY key LIMIT ?`,
        prefix,
        prefix + "\u{10FFFF}",
        cursor,
        now(),
        limit + 1,
      ).all<Row>();
      const page = results.slice(0, limit);
      const keys = page.map(({ key, metadata }) => ({
        name: key,
        metadata: metadata === null ? undefined : parse(looseObject({}), JSON.parse(metadata)),
      }));
      const last = page.at(-1);
      return results.length > limit && last
        ? { keys, list_complete: false, cursor: last.key }
        : { keys, list_complete: true };
    },
    async purge() {
      await sql("DELETE FROM oauth_records WHERE expires_at<=?", now()).run();
    },
  };
}
