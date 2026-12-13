import { parse } from "valibot";
import { ownerId } from "../../../modules/shared/domain.ts";
import type { Database } from "./client.ts";
import type { OnboardingStore } from "../../../modules/onboarding/ports.ts";

export function d1Onboarding(db: Database): OnboardingStore {
  return {
    async pending(digest, now) {
      const found = await db.$client
        .prepare("SELECT 1 AS ok FROM onboardings WHERE digest=? AND expires_at>?")
        .bind(digest, now)
        .first("ok");
      return found === 1;
    },
    async redeem(digest, keyDigests, now) {
      // One batch runs as a transaction, so a concurrent redemption sees the row
      // either before both inserts or after the delete.
      const results = await db.$client.batch<{ owner: string }>([
        ...keyDigests.map((key) =>
          db.$client
            .prepare(
              "INSERT INTO invitations(digest,owner) SELECT ?,owner FROM onboardings WHERE digest=? AND expires_at>? RETURNING owner",
            )
            .bind(key, digest, now),
        ),
        db.$client.prepare("DELETE FROM onboardings WHERE digest=?").bind(digest),
      ]);
      const owner = results[0]?.results[0]?.owner;
      return owner === undefined ? null : parse(ownerId, owner);
    },
    async register(owner, keyDigests) {
      await db.$client.batch(
        keyDigests.map((key) =>
          db.$client.prepare("INSERT INTO invitations(digest,owner) VALUES (?,?)").bind(key, owner),
        ),
      );
    },
  };
}
