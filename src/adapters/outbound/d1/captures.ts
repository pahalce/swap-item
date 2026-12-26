import { and, eq, gt, lte, isNull, inArray } from "drizzle-orm";
import { parse, safeParse } from "valibot";
import { capture } from "../../../modules/capture/domain.ts";
import type { CaptureStore } from "../../../modules/capture/ports.ts";
import { itemId, registerItem } from "../../../modules/item/domain.ts";
import { digest } from "../../../modules/shared/domain.ts";
import type { Digest, OwnerId } from "../../../modules/shared/domain.ts";
import type { Database } from "./client.ts";
import { itemCaptures as captures, pendingVideos as videos } from "./schema.ts";

const active = (id: Digest, now: number, owner?: OwnerId) =>
  and(
    eq(captures.digest, id),
    gt(captures.expiresAt, now),
    owner ? eq(captures.owner, owner) : undefined,
  );

export function d1Captures(db: Database): CaptureStore {
  const owned = (id: Digest, owner: OwnerId, now: number) =>
    inArray(
      videos.capture,
      db
        .select({ digest: captures.digest })
        .from(captures)
        .where(active(id, now, owner)),
    );
  return {
    async create({ id, owner, expiresAt }) {
      await db.insert(captures).values({ digest: id, owner, draft: {}, expiresAt });
    },
    async findUnexpired(id, now, owner) {
      const row = await db
        .select({
          draft: captures.draft,
          video: videos.id,
          still: videos.still,
          read: videos.read,
          approval: videos.approval,
        })
        .from(captures)
        .leftJoin(videos, eq(videos.capture, captures.digest))
        .where(active(id, now, owner))
        .get();
      if (!row) {
        return null;
      }
      if (row.video === null) {
        return parse(capture, { stage: "awaiting_video" });
      }
      const video = { videoId: row.video, still: row.still };
      const draft = safeParse(registerItem, row.draft);
      return parse(
        capture,
        row.approval !== null && draft.success
          ? { stage: "reviewed", ...video, draft: draft.output, approval: row.approval }
          : { stage: row.read ? "viewed" : "uploaded", ...video },
      );
    },
    async attachFirstVideo({ capture: id, videoId, still, now }) {
      const result = await db.$client
        .prepare(
          "INSERT OR IGNORE INTO pending_videos(capture,id,still) SELECT digest,?,? FROM item_captures WHERE digest=? AND expires_at>?",
        )
        .bind(videoId, Number(still), id, now)
        .run();
      return result.meta.changes === 1;
    },
    async replaceAccess({ capture: id, owner, access, validUntil, now }) {
      const row = await db
        .update(videos)
        .set({ access, validUntil })
        .where(owned(id, owner, now))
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
    async saveViewedReview({ capture: id, owner, draft, approval, now }) {
      const [result] = await db.batch([
        db
          .update(videos)
          .set({ approval })
          .where(and(owned(id, owner, now), eq(videos.read, true))),
        db
          .update(captures)
          .set({ draft })
          .where(
            and(
              active(id, now, owner),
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
    async videosWithoutCapture(limit) {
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
    async forgetDeletedVideos(abandoned) {
      await db.delete(videos).where(inArray(videos.capture, abandoned));
    },
  };
}
