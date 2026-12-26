import { parse } from "valibot";
import { d1Captures } from "./adapters/outbound/d1/captures.ts";
import { photoPath, videoPath } from "./edge/media-keys.ts";
import { discardVideos } from "./edge/video.ts";
import { d1Discovery } from "./adapters/outbound/d1/discovery.ts";
import { discoveryActions, swipeActions } from "./modules/discovery/application.ts";
import { createDb, healthy } from "./adapters/outbound/d1/client.ts";
import { browseItems, d1Items, viewableMedia } from "./adapters/outbound/d1/items.ts";
import { currentReport } from "./adapters/outbound/d1/reports.ts";
import { d1Matching } from "./adapters/outbound/d1/matching.ts";
import { d1Proposals } from "./adapters/outbound/d1/proposals.ts";
import { captureActions } from "./modules/capture/application.ts";
import { itemActions } from "./modules/item/application.ts";
import { exchangeActions } from "./modules/exchange/application.ts";
import { proposalId } from "./modules/exchange/domain.ts";
import { createPropose } from "./modules/matching/application.ts";
import { recommenders } from "./modules/recommendation/domain.ts";
import { digest, ownerId } from "./modules/shared/domain.ts";
import type { OwnerId } from "./modules/shared/domain.ts";
import { accountActions } from "./modules/account/application.ts";
import { d1Accounts } from "./adapters/outbound/d1/accounts.ts";
import { d1OauthRecords } from "./adapters/outbound/d1/oauth.ts";
import { discardUploadedMedia } from "./edge/photos.ts";

async function hash(text: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return parse(digest, new Uint8Array(bytes).toHex());
}

function generateKey() {
  return crypto.getRandomValues(new Uint8Array(32)).toHex();
}

const recommend = recommenders.wantedByThem;

const newOwner = () => parse(ownerId, crypto.randomUUID());

export function services(binding: D1Database, photos?: Pick<R2Bucket, "delete">) {
  const db = createDb(binding);
  const capture = captureActions(
    d1Captures(db),
    hash,
    generateKey,
    Date.now,
    photos ? (ids) => discardVideos(photos, ids) : undefined,
  );
  const oauthRecords = d1OauthRecords(db, Date.now);
  const propose = createPropose(
    d1Matching(db),
    async (signature) => parse(proposalId, await hash(signature)),
    Date.now,
  );
  return {
    healthy: () => healthy(db),
    account: accountActions(d1Accounts(db), hash, generateKey, newOwner, Date.now),
    itemPages(owner: OwnerId) {
      return {
        viewableVideo: (id: string) => viewableMedia(db, owner, id, videoPath(id)),
        viewablePhoto: (id: string) => viewableMedia(db, owner, id, photoPath(id)),
        report: () => currentReport(db, owner, Date.now()),
        mine: () => d1Items(db).inventory(owner),
        proposals: exchangeActions(d1Proposals(db), owner),
        ...swipeActions(
          d1Discovery(db),
          owner,
          propose,
          recommend,
          () => crypto.randomUUID(),
          Date.now,
        ),
        browse: (query: string, offset: number, limit: number) =>
          browseItems(db, query, offset, limit),
      };
    },
    analysisVideo: (token: string) => capture.analysisVideo(token),
    captureUpload: (token: string) => capture.upload(token),
    oauthRecords,
    agent(owner: OwnerId) {
      const items = itemActions(
        d1Items(db),
        owner,
        propose,
        Date.now,
        photos ? (media) => discardUploadedMedia(photos, media) : undefined,
      );
      return {
        report: () => currentReport(db, owner, Date.now()),
        ...capture.forOwner(owner, (draft, { id, still, gate }) =>
          items.register(draft, {
            id,
            video: videoPath(id),
            photo: still ? photoPath(id) : null,
            gate,
          }),
        ),
        ...discoveryActions(d1Discovery(db), owner, propose, recommend, () => crypto.randomUUID()),
        ...items,
        ...exchangeActions(d1Proposals(db), owner),
      };
    },
    async cleanup() {
      await capture.cleanup();
      await oauthRecords.purge();
    },
  };
}
