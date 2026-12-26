import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { setupTestD1 } from "../tests/d1.ts";
import { setupMembers } from "../tests/members.ts";
import { runSchedule } from "../tests/schedule.ts";
import { storeItem } from "../tests/stored-item.ts";
import { api } from "../tests/video.ts";

const d1 = setupTestD1();
const { env, member } = setupMembers(d1);
const minutes = 60_000;
const days = 24 * 60 * minutes;

async function uploadedCapture(id: string, expiresAt: number) {
  await d1.photos.put("videos/" + id, "video");
  await d1.db.batch([
    d1.db
      .prepare("INSERT INTO item_captures(digest,owner,draft,expires_at) VALUES (?,'a','{}',?)")
      .bind(id.padEnd(64, "0"), expiresAt),
    d1.db
      .prepare("INSERT INTO pending_videos(capture,id) VALUES (?,?)")
      .bind(id.padEnd(64, "0"), id),
  ]);
}

const countConnections = () => d1.db.prepare("SELECT count(*) AS n FROM oauth_records").first("n");

describe("定期実行", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("希望が一致する品がある時、本人が何もしなくても提案が届くこと", async () => {
    const { owner, token } = await member();
    await storeItem(d1.db, { owner, title: "本", tags: ["本"], wants: "時計" });
    await storeItem(d1.db, { owner: "other", title: "時計", tags: ["時計"], wants: "本" });

    await runSchedule(env());

    const proposals = await (await api(env(), token, "list_proposals", {})).json();
    expect(proposals).toMatchObject([{ status: "pending", receive: { title: "時計" } }]);
  });

  it("期限切れの撮影と有効な撮影がある時、期限切れの動画だけを消すこと", async () => {
    await uploadedCapture("e", Date.now() - 1);
    await uploadedCapture("a", Date.now() + 10 * minutes);

    await runSchedule(env());

    expect(await d1.photos.head("videos/e")).toBeNull();
    expect(await d1.photos.head("videos/a")).not.toBeNull();
    const { results } = await d1.db.prepare("SELECT id FROM pending_videos").all();
    expect(results).toEqual([{ id: "a" }]);
  });

  it("AIとの接続が期限を過ぎた時、接続の記録を消すこと", async () => {
    await member();
    const before = await countConnections();
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 200 * days });

    await runSchedule(env());

    expect(before).toBeGreaterThan(0);
    expect(await countConnections()).toBe(0);
  });
});
