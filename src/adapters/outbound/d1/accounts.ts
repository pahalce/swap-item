import { and, eq, gt, lte } from "drizzle-orm";
import { nullable, parse } from "valibot";
import { login } from "../../../modules/account/domain.ts";
import type { AccountStore } from "../../../modules/account/ports.ts";
import { ownerId } from "../../../modules/shared/domain.ts";
import type { Database } from "./client.ts";
import { accounts, accountSessions as sessions, logins } from "./schema.ts";

export function d1Accounts(db: Database): AccountStore {
  return {
    async beginLogin({ now, ...row }) {
      await db.batch([
        db.delete(logins).where(lte(logins.expiresAt, now)),
        db.insert(logins).values(row),
      ]);
    },
    async consumeLogin(state, now) {
      const row = await db
        .delete(logins)
        .where(and(eq(logins.state, state), gt(logins.expiresAt, now)))
        .returning()
        .get();
      return parse(nullable(login), row ?? null);
    },
    async findOrRegister({ subject, email }, ownerIfNew, now) {
      const row = await db
        .insert(accounts)
        .values({ subject, email, owner: ownerIfNew, createdAt: now })
        .onConflictDoUpdate({ target: accounts.subject, set: { email } })
        .returning({ owner: accounts.owner })
        .get();
      return parse(ownerId, row.owner);
    },
    async startSession({ now, session, owner, expiresAt }) {
      await db.batch([
        db.delete(sessions).where(lte(sessions.expiresAt, now)),
        db.insert(sessions).values({ digest: session, owner, expiresAt }),
      ]);
    },
    async sessionOwner(session, now) {
      const row = await db
        .select({ owner: sessions.owner })
        .from(sessions)
        .where(and(eq(sessions.digest, session), gt(sessions.expiresAt, now)))
        .get();
      return parse(nullable(ownerId), row?.owner ?? null);
    },
    async endSession(session) {
      await db.delete(sessions).where(eq(sessions.digest, session));
    },
    async email(owner) {
      const row = await db
        .select({ email: accounts.email })
        .from(accounts)
        .where(eq(accounts.owner, owner))
        .get();
      return row?.email ?? null;
    },
  };
}
