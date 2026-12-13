import { and, eq, gt, lte } from "drizzle-orm";
import { parse } from "valibot";
import type { InferOutput } from "valibot";
import { prepareItem } from "../../../modules/item/domain.ts";
import type { Database } from "./client.ts";
import { captures, invitations } from "./schema.ts";

export async function storeCapture(
  db: Database,
  digest: string,
  invitation: string,
  draft: InferOutput<typeof prepareItem>,
  expiresAt: number,
) {
  await db.insert(captures).values({ digest, invitation, draft, expiresAt });
}

export async function readCapture(db: Database, digest: string, now: number) {
  const row = await db
    .select({ owner: invitations.owner, draft: captures.draft })
    .from(captures)
    .innerJoin(invitations, eq(captures.invitation, invitations.digest))
    .where(and(eq(captures.digest, digest), gt(captures.expiresAt, now)))
    .get();
  return row ? { owner: row.owner, draft: parse(prepareItem, row.draft) } : null;
}

export async function expireCaptures(db: Database, now: number) {
  await db.delete(captures).where(lte(captures.expiresAt, now));
}
