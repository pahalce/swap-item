import { finishVideo, api, postVideo, videoBytes } from "../tests/video.ts";
import { parse, object, string } from "valibot";
import { describe, expect, it, vi } from "vite-plus/test";
import { setupTestD1 } from "../tests/d1.ts";
import { services } from "./composition.ts";
import app from "./index.ts";

const d1 = setupTestD1();
function request(path: string, cookie = "", method = "GET") {
  return app.request(path, { method, headers: { cookie } }, { DB: d1.db, PHOTOS: d1.photos });
}
async function login(key: string, origin = "https://localhost") {
  return app.request(
    "https://localhost/items",
    {
      method: "POST",
      headers: { origin },
      body: new URLSearchParams({ key }),
    },
    { DB: d1.db, PHOTOS: d1.photos },
  );
}
async function member() {
  const keys = await services(d1.db).onboarding.signUp();
  const response = await login(keys.muse);
  const cookie = response.headers.get("set-cookie")?.split(";")[0];
  if (!cookie) {
    throw new Error("ログインできません");
  }
  return { ...keys, cookie };
}

async function add(
  owner: string,
  description: string,
  state = "public",
  photo: string | null = "https://example.org/item.jpg",
) {
  await d1.db
    .prepare(`INSERT INTO items(id,owner,description,photo,tags,criteria,search_text,exchanged)
 VALUES (?,?,?,?,'["雑貨"]',?,?,?)`)
    .bind(
      crypto.randomUUID(),
      owner,
      description,
      photo,
      state === "draft" ? null : '[["希望の品"]]',
      state === "private" || state === "draft" ? null : description + " 雑貨",
      state === "done" ? 1 : 0,
    )
    .run();
}

describe("商品の閲覧", () => {
  it("公開状態の異なる商品がある時、みんなの商品には本人を含む公開中の未交換品だけが表示されること", async () => {
    // Arrange
    const { owner, cookie } = await member();
    await add(owner, "自分の品");
    await add("other", "相手の品<script>");
    await add("other", "秘密の品", "private", "https://example.org/private.jpg");
    await add("other", "交換した品", "done");
    await add("other", "準備中の品", "draft");

    // Act
    const page = await (await request("/items", cookie)).text();

    // Assert
    expect(page).toContain("自分の品");
    expect(page).toContain("相手の品&lt;script&gt;");
    expect(page).not.toMatch(/秘密の品|交換した品|準備中の品|希望の品|private.jpg|<script>/u);
    expect(page).not.toContain(owner);
    expect(page).toContain('src="https://example.org/item.jpg"');
  });
  it("自分の商品を開いた時、本人の全状態の商品と交換条件だけが表示されること", async () => {
    // Arrange
    const { owner, cookie } = await member();
    await add(owner, "秘密の品", "private", "https://example.org/private.jpg");
    await add(owner, "交換した品", "done");
    await add(owner, "準備中の品", "draft");
    await add("other", "相手の品");

    // Act
    const page = await (await request("/items/mine?owner=other", cookie)).text();

    // Assert
    for (const value of [
      'src="https://example.org/private.jpg"',
      "秘密の品",
      "検索非公開",
      "希望の品",
      "交換した品",
      "交換済み",
      "準備中の品",
      "条件未設定",
    ]) {
      expect(page).toContain(value);
    }
    expect(page).not.toContain("相手の品");
  });
  it("画像のない既存商品を開いた時、説明と画像未登録の表示が残ること", async () => {
    // Arrange
    const { owner, cookie } = await member();
    await add(owner, "古い商品", "public", null);

    // Act
    const page = await (await request("/items", cookie)).text();

    // Assert
    expect(page).toContain("古い商品");
    expect(page).toContain("画像未登録");
    expect(page).not.toContain("<img");
  });
  it("検索結果が12件を超える時、次ページに残りの一致商品が表示されること", async () => {
    // Arrange
    const { cookie } = await member();
    for (let i = 0; i < 13; i++) {
      await add("other", "book" + i);
    }
    await add("other", "時計");

    // Act
    const first = await (await request("/items?q=BOOK", cookie)).text();
    const next = await (await request("/items?q=BOOK&offset=12", cookie)).text();

    // Assert
    expect(first.match(/<article>/gu)).toHaveLength(12);
    expect(first).toContain("q=BOOK&amp;offset=12");
    expect(next.match(/<article>/gu)).toHaveLength(1);
    expect(next).not.toMatch(/時計|次のページ/u);
  });
});

describe("一覧の閲覧セッション", () => {
  it("接続URLでログインした時、鍵を含まないセッションCookieが発行されること", async () => {
    // Arrange
    const { chatgpt } = await services(d1.db).onboarding.signUp();

    // Act
    const response = await login("https://localhost/mcp/" + chatgpt);

    // Assert
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/items");
    const cookie = response.headers.get("set-cookie");
    expect(cookie).not.toContain(chatgpt);
    for (const attr of ["HttpOnly", "Secure", "SameSite=Lax", "Path=/items", "Max-Age=1800"]) {
      expect(cookie).toContain(attr);
    }
  });
  it.each(["/items", "/items/mine"])(
    "%s を未認証で開いた時、ログイン画面が表示されること",
    async (path) => {
      // Arrange
      await add("other", "登録品");

      // Act
      const response = await request(path);

      // Assert
      expect(response.headers.get("cache-control")).toBe("no-store");
      const page = await response.text();
      expect(page).toContain('name="key"');
      expect(page).not.toContain("登録品");
    },
  );
  it("未登録の鍵を送信した時、閲覧用Cookieが発行されないこと", async () => {
    // Arrange
    const key = "a".repeat(64);

    // Act
    const response = await login(key);

    // Assert
    expect(response.status).toBe(401);
    expect(response.headers.has("set-cookie")).toBe(false);
    expect(await response.text()).not.toContain(key);
  });
  it("外部サイトからログインを試みた時、拒否されること", async () => {
    // Arrange
    const { muse } = await services(d1.db).onboarding.signUp();

    // Act
    const response = await login(muse, "https://example.org");

    // Assert
    expect(response.status).toBe(403);
    expect(response.headers.has("set-cookie")).toBe(false);
  });
  it.each(["ログアウト", "鍵の失効", "期限切れ"])(
    "%s の後に同じCookieでアクセスした時、再ログインが必要になること",
    async (reason) => {
      // Arrange
      const { cookie } = await member();
      if (reason === "ログアウト") {
        await request("/items/logout", cookie, "POST");
      }
      if (reason === "鍵の失効") {
        await d1.db.prepare("DELETE FROM invitations").run();
      }
      if (reason === "期限切れ") {
        await d1.db.prepare("UPDATE item_sessions SET expires_at=0").run();
      }

      // Act
      const response = await request("/items/mine", cookie);

      // Assert
      expect(await response.text()).toContain('name="key"');
    },
  );
});

function env() {
  return { DB: d1.db, PHOTOS: d1.photos };
}
async function prepareVideo(key: string) {
  return parse(
    object({ captureId: string(), captureUrl: string() }),
    await (await api(env(), key, "prepare_item", {})).json(),
  );
}
function publish(key: string, terms: object = {}) {
  return finishVideo(env(), key, {
    videoAnalysis: { title: "文庫本", description: "表紙に傷", tags: ["本"] },
    ...terms,
  });
}
function upload(url: string, bytes = videoBytes, mime = "video/mp4") {
  return postVideo({ DB: d1.db, PHOTOS: d1.photos }, url, bytes, mime);
}

describe("動画の投稿と閲覧", () => {
  const png = Uint8Array.fromBase64(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
  );
  async function legacyPhoto(owner: string) {
    const id = crypto.randomUUID();
    await d1.photos.put(id, png, { httpMetadata: { contentType: "image/png" } });
    await d1.db
      .prepare("INSERT INTO items(id,owner,photo,tags) VALUES (?,?,?,?)")
      .bind(id, owner, "/items/photos/" + id, '["本"]')
      .run();
  }
  it("希望メモと希望タグを付けて公開した時、メモは本人だけに表示されること", async () => {
    // Arrange
    const owner = await member();
    const other = await member();
    const preference = "高価なものなら相談したい";

    // Act
    const response = await publish(owner.muse, {
      preference,
      alternatives: [["洗濯機"], ["冷蔵庫"]],
      searchable: true,
    });
    const mine = await (await request("/items/mine", owner.cookie)).text();
    const catalog = await (await request("/items", other.cookie)).text();

    // Assert
    expect(response.status).toBe(200);
    expect(catalog).toContain("<video");
    expect(mine).toContain(preference);
    expect(mine).toContain("冷蔵庫 または 洗濯機");
    expect(catalog).toContain("文庫本");
    expect(catalog).not.toContain(preference);
  });
  it("希望メモだけで登録した時、下書きとして本人の定期報告に反映されること", async () => {
    // Arrange
    const owner = await member();
    const other = await member();
    await publish(owner.muse, { preference: "洗濯機が気になる" });

    // Act
    await services(d1.db).findExchanges();
    const report = await (await request("/items/report", owner.cookie)).text();
    const unrelated = await (await request("/items/report", other.cookie)).text();

    // Assert
    expect(report).toContain("条件未設定の品は探索が始まっていません");
    expect(unrelated).toContain("初回の集計を待っています");
    expect((await request("/items/report")).status).toBe(401);
  });
  it("既存の非公開写真がある時、本人だけが閲覧できること", async () => {
    // Arrange
    const owner = await member();
    const other = await member();

    // Act
    await legacyPhoto(owner.owner);
    const page = await (await request("/items/mine", owner.cookie)).text();
    const path = page.match(/src="(\/items\/photos\/[^"]+)"/u)?.[1] ?? "/";
    const photo = await request(path, owner.cookie);
    const denied = await request(path, other.cookie);

    // Assert
    expect(photo.headers.get("content-type")).toBe("image/png");
    expect(new Uint8Array(await photo.arrayBuffer())).toEqual(png);
    expect(denied.status).toBe(404);
  });
  it("登録上限に達した時、確定できず仮動画が期限後に削除されること", async () => {
    // Arrange
    const { owner, muse } = await member();
    for (let i = 0; i < 20; i++) {
      await add(owner, String(i));
    }
    // Act
    const response = await publish(muse);
    const { id } = parse(
      object({ id: string() }),
      await d1.db.prepare("SELECT id FROM pending_videos").first(),
    );
    await d1.db.prepare("UPDATE captures SET expires_at=0").run();
    await services(d1.db, d1.photos).findExchanges();
    // Assert
    expect(response.status).toBe(400);
    expect(await d1.photos.get("videos/" + id)).toBeNull();
  });
  it("商品を検索公開した時、他の登録者も写真を閲覧できること", async () => {
    // Arrange
    const owner = await member();
    const other = await member();
    await legacyPhoto(owner.owner);
    const actions = await services(d1.db).authenticate(owner.muse);
    const item = (await actions!.listItems())[0]!;
    await actions!.setConditions({ itemId: item.id, alternatives: [["時計"]] });

    // Act
    const photo = await request(item.photo!, other.cookie);

    // Assert
    expect(photo.status).toBe(200);
    expect(new Uint8Array(await photo.arrayBuffer())).toEqual(png);
  });
  it("写真付きの商品をAIから削除した時、R2の写真も削除され閲覧できなくなること", async () => {
    // Arrange
    const owner = await member();
    await legacyPhoto(owner.owner);
    const item = (await (await services(d1.db).authenticate(owner.muse))!.listItems())[0]!;

    // Act
    const response = await api(env(), owner.muse, "remove_item", { itemId: item.id });

    // Assert
    expect(await response.json()).toEqual({ id: item.id, removed: true });
    expect(await d1.photos.get(item.photo!.slice("/items/photos/".length))).toBeNull();
    expect((await request(item.photo!, owner.cookie)).status).toBe(404);
  });
  it("写真や映像のないファイルを送った時、登録せずに同じリンクで再試行できること", async () => {
    // Arrange
    const { muse } = await member();
    const { captureUrl: url } = await prepareVideo(muse);

    // Act
    const image = await upload(url, png, "image/png");
    const invalid = await upload(url, png);
    const retried = await upload(url);

    // Assert
    expect(image.status).toBe(415);
    expect(invalid.status).toBe(400);
    expect(retried.status).toBe(201);
  });
  it("同じ動画投稿リンクに同時送信した時、1件だけ保存されること", async () => {
    // Arrange
    const { muse } = await member();
    const { captureUrl: url } = await prepareVideo(muse);
    const before = await d1.photos.list();

    // Act
    const results = await Promise.all([upload(url), upload(url)]);

    // Assert
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect((await d1.photos.list()).objects).toHaveLength(before.objects.length + 1);
    expect((await request(url)).status).toBe(410);
  });
  it("投稿リンクが期限切れの時、動画を登録できないこと", async () => {
    // Arrange
    const { captureUrl: url } = await prepareVideo((await member()).muse);
    await d1.db.prepare("UPDATE captures SET expires_at=0").run();

    // Act
    const response = await upload(url);

    // Assert
    expect(response.status).toBe(410);
  });
  it("非公開の品を受け取る提案がある時、本人が動画を部分再生でき辞退後は閲覧できないこと", async () => {
    // Arrange
    const a = await member(),
      b = await member(),
      other = await member();
    const terms = { alternatives: [["本"]], searchable: false };
    await publish(a.muse, terms);
    await publish(b.muse, terms);
    await services(d1.db).findExchanges();
    const actions = await services(d1.db).authenticate(a.muse);
    const [offer] = await actions!.listProposals();
    const path = offer!.receive.video!;
    const watch = "/items/watch/" + offer!.receive.id;

    // Act
    const page = await request(watch, a.cookie);
    const playback = await app.request(
      path,
      { headers: { cookie: a.cookie, Range: "bytes=4-7" } },
      { DB: d1.db, PHOTOS: d1.photos },
    );
    const unrelated = await request(path, other.cookie);
    await actions!.respond({ proposalId: offer!.id, decision: "decline" });
    const after = await request(path, a.cookie);

    // Assert
    expect(await page.text()).toContain(path);
    expect(playback.status).toBe(206);
    expect(playback.headers.get("Content-Range")).toBe("bytes 4-7/" + videoBytes.length);
    expect(await playback.text()).toBe("ftyp");
    expect(unrelated.status).toBe(404);
    expect(after.status).toBe(404);
  });
  it("既存の非公開写真の品を受け取る提案がある時、辞退後は写真を閲覧できないこと", async () => {
    // Arrange
    const a = await member();
    const b = await member();
    const terms = { alternatives: [["本"]], searchable: false };
    await publish(a.muse, terms);
    await publish(b.muse, terms);
    await services(d1.db).findExchanges();
    const actions = await services(d1.db).authenticate(a.muse);
    const [offer] = await actions!.listProposals();
    const { id } = offer!.receive;
    const path = "/items/photos/" + id;
    await d1.photos.put(id, png, { httpMetadata: { contentType: "image/png" } });
    await d1.db.prepare("UPDATE items SET photo=? WHERE id=?").bind(path, id).run();

    // Act
    const pending = await request(path, a.cookie);
    await actions!.respond({ proposalId: offer!.id, decision: "decline" });
    const declined = await request(path, a.cookie);
    const own = await request(path, b.cookie);

    // Assert
    expect(pending.status).toBe(200);
    expect(declined.status).toBe(404);
    expect(own.status).toBe(200);
  });
  it("撮影リンクの到達確認をHEADで受けた時、リンクが使えることを返し撮影は続けられること", async () => {
    // Arrange
    const { captureUrl } = await prepareVideo((await member()).muse);

    // Act
    const probe = await app.request(captureUrl, { method: "HEAD" }, env());
    const sent = await upload(captureUrl);

    // Assert
    expect(probe.status).toBe(200);
    expect(sent.status).toBe(201);
  });
  it("動画を送った端末の接続が切れても、保存か後始末が終わるまで処理を続けること", async () => {
    // Arrange
    const { captureUrl } = await prepareVideo((await member()).muse);
    const waitUntil = vi.fn<(work: Promise<unknown>) => void>();

    // Act
    await app.request(
      captureUrl,
      { method: "POST", headers: { "content-type": "image/png" }, body: png },
      env(),
      { waitUntil, passThroughOnException: () => {}, props: {} },
    );

    // Assert
    expect(await waitUntil.mock.calls[0]?.[0]).toMatchObject({ status: 415 });
  });
  it("出品者が動画付きの品を削除した時、元動画も削除されること", async () => {
    // Arrange
    const owner = await member();
    const { id } = parse(object({ id: string() }), await (await publish(owner.muse)).json());

    // Act
    const before = await request("/items/videos/" + id, owner.cookie);
    await api(env(), owner.muse, "remove_item", { itemId: id });

    // Assert
    expect(new Uint8Array(await before.arrayBuffer())).toEqual(videoBytes);
    expect(await d1.photos.get("videos/" + id)).toBeNull();
  });
});

async function start(key: string) {
  const { captureId, captureUrl } = await prepareVideo(key);
  await upload(captureUrl);
  return { captureId };
}
async function issue(key: string, input: { captureId: string }) {
  return parse(
    object({ videoUrl: string() }),
    await (await api(env(), key, "get_capture_video", input)).json(),
  ).videoUrl;
}
describe("動画を確認してから会話で登録", () => {
  const draft = { videoAnalysis: { title: "カメラ", description: "角に傷", tags: ["カメラ"] } };
  it("撮影を確定した時、接続元だけが元動画のURLを発行でき、動画取得前は登録案を作れないこと", async () => {
    // Arrange
    const { muse } = await member(),
      other = await member();
    const input = await start(muse);
    // Act
    const denied = await api(env(), other.muse, "get_capture_video", input);
    const old = await issue(muse, input);
    const url = await issue(muse, input);
    const early = await api(env(), muse, "review_item", { ...input, ...draft });
    const video = await request(url);
    await d1.db.prepare("UPDATE pending_videos SET valid_until=0").run();
    // Assert
    expect(denied.status).toBe(400);
    expect(early.status).toBe(400);
    expect((await request(old)).status).toBe(404);
    expect(new Uint8Array(await video.arrayBuffer())).toEqual(videoBytes);
    expect((await request(url)).status).toBe(404);
    expect(await (await api(env(), muse, "list_items", {})).json()).toEqual([]);
  });
  it("確認案を修正した時、同意した最新版だけを一度登録でき、解析URLが失効すること", async () => {
    // Arrange
    const { muse } = await member();
    const input = await start(muse);
    const url = await issue(muse, input);
    await (await request(url)).arrayBuffer();
    const review = async (title: string) =>
      parse(
        object({ confirmationId: string() }),
        await (
          await api(env(), muse, "review_item", {
            ...input,
            videoAnalysis: { ...draft.videoAnalysis, title },
            alternatives: [["本"]],
          })
        ).json(),
      );
    const first = await review("カメラ");
    const final = await review("一眼レフ");
    const register = (version: object, confirmed: boolean) =>
      api(env(), muse, "register_item", { ...input, ...version, confirmed });
    // Act
    const stale = await register(first, true);
    const declined = await register(final, false);
    const before = await (await api(env(), muse, "list_items", {})).json();
    const results = await Promise.all([register(final, true), register(final, true)]);
    // Assert
    expect(stale.status).toBe(400);
    expect(declined.status).toBe(400);
    expect(before).toEqual([]);
    expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 400]);
    expect(await (await api(env(), muse, "list_items", {})).json()).toMatchObject([
      { title: "一眼レフ", searchable: false },
    ]);
    expect((await request(url)).status).toBe(404);
    expect(await d1.db.prepare("SELECT id FROM pending_videos").first()).toBeNull();
  });
});
