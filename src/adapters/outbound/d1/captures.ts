import { and, eq, gt, lte, isNull, inArray } from "drizzle-orm";
import { safeParse } from "valibot";
import type { InferOutput } from "valibot";
import { registerItem } from "../../../modules/item/domain.ts";
import type { Database } from "./client.ts";
import { captures, pendingVideos as videos } from "./schema.ts";

const active = (digest: string, invitation?: string) =>
  and(
    eq(captures.digest, digest),
    gt(captures.expiresAt, Date.now()),
    invitation ? eq(captures.invitation, invitation) : undefined,
  );
export function captureStore(db: Database) {
  const owned = (digest: string, invitation: string) =>
    inArray(
      videos.capture,
      db.select({ digest: captures.digest }).from(captures).where(active(digest, invitation)),
    );
  return {
    async create(digest: string, invitation: string, expiresAt: number) {
      await db.insert(captures).values({ digest, invitation, draft: {}, expiresAt });
    },
    async available(digest: string) {
      const row = await db
        .select({ video: videos.id })
        .from(captures)
        .leftJoin(videos, eq(videos.capture, captures.digest))
        .where(active(digest))
        .get();
      return row ? { uploaded: row.video !== null } : null;
    },
    async attach(digest: string, id: string) {
      const result = await db.$client
        .prepare(
          "INSERT OR IGNORE INTO pending_videos(capture,id) SELECT digest,? FROM captures WHERE digest=? AND expires_at>?",
        )
        .bind(id, digest, Date.now())
        .run();
      return result.meta.changes === 1;
    },
    async grant(digest: string, invitation: string, access: string, validUntil: number) {
      return db
        .update(videos)
        .set({ access, validUntil })
        .where(owned(digest, invitation))
        .returning({ id: videos.id })
        .get();
    },
    async resolve(access: string) {
      return db
        .select({ id: videos.id })
        .from(videos)
        .innerJoin(captures, eq(videos.capture, captures.digest))
        .where(
          and(
            eq(videos.access, access),
            gt(videos.validUntil, Date.now()),
            gt(captures.expiresAt, Date.now()),
          ),
        )
        .get();
    },
    async markRead(access: string) {
      await db.update(videos).set({ read: true }).where(eq(videos.access, access));
    },
    async review(
      digest: string,
      invitation: string,
      draft: InferOutput<typeof registerItem>,
      approval: string,
    ) {
      const [result] = await db.batch([
        db
          .update(videos)
          .set({ approval })
          .where(and(owned(digest, invitation), eq(videos.read, true))),
        db
          .update(captures)
          .set({ draft })
          .where(
            and(
              active(digest, invitation),
              inArray(
                captures.digest,
                db
                  .select({ capture: videos.capture })
                  .from(videos)
                  .where(eq(videos.approval, approval)),
              ),
            ),
          ),
      ]);
      return result.meta.changes === 1;
    },
    async approved(digest: string, invitation: string, approval: string) {
      const row = await db
        .select({ id: videos.id, draft: captures.draft })
        .from(captures)
        .innerJoin(videos, eq(videos.capture, captures.digest))
        .where(and(active(digest, invitation), eq(videos.approval, approval)))
        .get();
      const draft = safeParse(registerItem, row?.draft);
      return row && draft.success ? { id: row.id, draft: draft.output } : null;
    },
    async expire(bucket?: Pick<R2Bucket, "delete">) {
      await db.delete(captures).where(lte(captures.expiresAt, Date.now()));
      if (!bucket) {
        return;
      }
      const abandoned = await db
        .select({ id: videos.id, capture: videos.capture })
        .from(videos)
        .leftJoin(captures, eq(videos.capture, captures.digest))
        .where(isNull(captures.digest))
        .limit(100);
      if (abandoned.length) {
        await bucket.delete(abandoned.map((row) => "videos/" + row.id));
        await db.delete(videos).where(
          inArray(
            videos.capture,
            abandoned.map((row) => row.capture),
          ),
        );
      }
    },
  };
}
