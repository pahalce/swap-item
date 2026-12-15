import { ownerId } from "../../../modules/shared/domain.ts";
import { parse, nullable, string } from "valibot";
import type { AuthRequest } from "@cloudflare/workers-oauth-provider";
import { generateRandomState } from "oauth4webapi";

export type LoginFlow = {
  state: string;
  nonce: string;
  verifier: string;
  authorization: string | null;
  link_session: string | null;
};

export function identityStore(
  db: D1Database,
  time: () => number,
  newOwner: () => string,
  fingerprint: (value: string) => Promise<string>,
) {
  return {
    async begin(
      browser: string,
      flow: Omit<LoginFlow, "authorization">,
      authorization?: AuthRequest,
    ) {
      const now = time();
      await db.batch([
        db.prepare("DELETE FROM login_flows WHERE expires <= ?").bind(now),
        db.prepare("DELETE FROM web_sessions WHERE expires <= ?").bind(now),
        db
          .prepare(
            "INSERT INTO login_flows (digest,state,nonce,verifier,authorization,link_session,expires) VALUES (?,?,?,?,?,?,?)",
          )
          .bind(
            await fingerprint(browser),
            flow.state,
            flow.nonce,
            flow.verifier,
            authorization ? JSON.stringify(authorization) : null,
            flow.link_session,
            now + 300_000,
          ),
      ]);
    },
    async consume(browser: string, state: string) {
      return db
        .prepare("DELETE FROM login_flows WHERE digest=? AND state=? AND expires>? RETURNING *")
        .bind(await fingerprint(browser), state, time())
        .first<LoginFlow>();
    },
    async resolve(subject: string, link: string | null) {
      const read = db.prepare("SELECT owner FROM google_identities WHERE subject=?").bind(subject);
      if (link) {
        const proof =
          "SELECT i.owner FROM item_sessions s JOIN invitations i ON s.invitation=i.digest WHERE s.digest=? AND s.expires_at>?";
        const now = time();
        const [, result] = await db.batch<{ owner: string }>([
          db
            .prepare(
              "INSERT OR IGNORE INTO google_identities(subject,owner) SELECT ?,p.owner FROM (" +
                proof +
                ") AS p",
            )
            .bind(subject, link, now),
          db
            .prepare(
              "SELECT owner FROM google_identities WHERE subject=? AND owner=(" + proof + ")",
            )
            .bind(subject, link, now),
        ]);
        return parse(nullable(string()), result?.results[0]?.owner ?? null);
      }
      await db
        .prepare("INSERT OR IGNORE INTO google_identities(subject,owner) VALUES (?,?)")
        .bind(subject, newOwner())
        .run();
      return read.first<string>("owner");
    },
    async session(owner: string) {
      const token = "g." + generateRandomState();
      await db
        .prepare("INSERT INTO web_sessions VALUES (?,?,?)")
        .bind(await fingerprint(token), owner, time() + 1_800_000)
        .run();
      return token;
    },
    async sessionOwner(token: string) {
      const owner = await db
        .prepare("SELECT owner FROM web_sessions WHERE digest=? AND expires>?")
        .bind(await fingerprint(token), time())
        .first<string>("owner");
      return parse(nullable(ownerId), owner);
    },
    async endSession(token: string) {
      await db
        .prepare("DELETE FROM web_sessions WHERE digest=?")
        .bind(await fingerprint(token))
        .run();
    },
    async clients(owner: string) {
      return (
        await db
          .prepare("SELECT client FROM client_connections WHERE owner=? ORDER BY client")
          .bind(owner)
          .all<{ client: string }>()
      ).results;
    },
    async connect(owner: string, client: string, generation: string) {
      await db
        .prepare(
          "INSERT INTO client_connections(owner,client,generation) VALUES (?,?,?) ON CONFLICT(owner,client) DO UPDATE SET generation=excluded.generation",
        )
        .bind(owner, client, generation)
        .run();
    },
    async disconnect(session: string, client: string) {
      await db
        .prepare(
          "DELETE FROM client_connections WHERE client=? AND owner=(SELECT owner FROM web_sessions WHERE digest=? AND expires>?)",
        )
        .bind(client, await fingerprint(session), time())
        .run();
    },
    async redeem(owner: string, client: string, generation: string, credential: string) {
      const digest = await fingerprint(credential);
      const now = time();
      // Keep markers longer than the provider's longest credential lifetime (24 hours).
      const [used] = await db.batch([
        db
          .prepare(
            "INSERT OR IGNORE INTO redeemed_credentials(digest,expires) SELECT ?,? FROM client_connections WHERE owner=? AND client=? AND generation=?",
          )
          .bind(digest, now + 25 * 60 * 60 * 1000, owner, client, generation),
        db.prepare("DELETE FROM redeemed_credentials WHERE expires<=?").bind(now),
      ]);
      if (used?.meta.changes === 1) {
        return true;
      }
      await db
        .prepare("DELETE FROM client_connections WHERE owner=? AND client=? AND generation=?")
        .bind(owner, client, generation)
        .run();
      return false;
    },
    async connected(owner: string, client: string, generation: unknown) {
      if (typeof generation !== "string") {
        return false;
      }
      return !!(await db
        .prepare("SELECT 1 FROM client_connections WHERE owner=? AND client=? AND generation=?")
        .bind(owner, client, generation)
        .first());
    },
  };
}
