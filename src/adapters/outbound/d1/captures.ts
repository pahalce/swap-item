import { and, eq, gt, lte, isNull, inArray } from "drizzle-orm";
import { parse, safeParse } from "valibot";
import { capture } from "../../../modules/capture/domain.ts";
import type { CaptureStore } from "../../../modules/capture/ports.ts";
import { itemId, registerItem } from "../../../modules/item/domain.ts";
import { digest } from "../../../modules/shared/domain.ts";
import type { Digest } from "../../../modules/shared/domain.ts";
import type { Database } from "./client.ts";
import { captures, pendingVideos as videos } from "./schema.ts";

const active = (id: Digest, now: number, key?: Digest) =>
  and(
    eq(captures.digest, id),
    gt(captures.expiresAt, now),
    key ? eq(captures.invitation, key) : undefined,
  );

export function d1Captures(db: Database): CaptureStore {
  const owned = (id: Digest, key: Digest, now: number) =>
    inArray(
      videos.capture,
      db
        .select({ digest: captures.digest })
        .from(captures)
        .where(active(id, now, key)),
    );
  return {
    async create({ id, key, expiresAt }) {
      await db.insert(captures).values({ digest: id, invitation: key, draft: {}, expiresAt });
    },
    async find(id, now, key) {
      const row = await db
        .select({
          draft: captures.draft,
          video: videos.id,
          read: videos.read,
          approval: videos.approval,
        })
        .from(captures)
        .leftJoin(videos, eq(videos.capture, captures.digest))
        .where(active(id, now, key))
        .get();
      if (!row) {
        return null;
      }
      if (row.video === null) {
        return parse(capture, { stage: "awaiting_video" });
      }
      const draft = safeParse(registerItem, row.draft);
      return parse(
        capture,
        row.approval !== null && draft.success
          ? { stage: "reviewed", videoId: row.video, draft: draft.output, approval: row.approval }
          : { stage: row.read ? "viewed" : "uploaded", videoId: row.video },
      );
    },
    async attach(id, videoId, now) {
      const result = await db.$client
        .prepare(
          "INSERT OR IGNORE INTO pending_videos(capture,id) SELECT digest,? FROM captures WHERE digest=? AND expires_at>?",
        )
        .bind(videoId, id, now)
        .run();
      return result.meta.changes === 1;
    },
    async grant({ capture: id, key, access, validUntil, now }) {
      const row = await db
        .update(videos)
        .set({ access, validUntil })
        .where(owned(id, key, now))
        .returning({ id: videos.id })
        .get();
      return row !== undefined;
    },
    async resolve(access, now) {
      const row = await db
        .select({ id: videos.id })
        .from(videos)
        .innerJoin(captures, eq(videos.capture, captures.digest))
        .where(
          and(eq(videos.access, access), gt(videos.validUntil, now), gt(captures.expiresAt, now)),
        )
        .get();
      return row ? parse(itemId, row.id) : null;
    },
    async markViewed(access) {
      await db.update(videos).set({ read: true }).where(eq(videos.access, access));
    },
    async saveReview({ capture: id, key, draft, approval, now }) {
      const [result] = await db.batch([
        db
          .update(videos)
          .set({ approval })
          .where(and(owned(id, key, now), eq(videos.read, true))),
        db
          .update(captures)
          .set({ draft })
          .where(
            and(
              active(id, now, key),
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
    async expire(now) {
      await db.delete(captures).where(lte(captures.expiresAt, now));
    },
    async abandoned(limit) {
      const rows = await db
        .select({ id: videos.id, capture: videos.capture })
        .from(videos)
        .leftJoin(captures, eq(videos.capture, captures.digest))
        .where(isNull(captures.digest))
        .limit(limit);
      return rows.map((row) => ({
        capture: parse(digest, row.capture),
        videoId: parse(itemId, row.id),
      }));
    },
    async forget(abandoned) {
      await db.delete(videos).where(inArray(videos.capture, abandoned));
    },
  };
}
