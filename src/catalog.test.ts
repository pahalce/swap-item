import { finishVideo, api, postVideo, stillBytes, videoBytes } from "../tests/video.ts";
import { parse, object, string } from "valibot";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { setupTestD1 } from "../tests/d1.ts";
import { origin } from "../tests/google.ts";
import { setupMembers } from "../tests/members.ts";
import { runSchedule } from "../tests/schedule.ts";
import { storeItem } from "../tests/stored-item.ts";
import type { StoredState } from "../tests/stored-item.ts";
import { services } from "./composition.ts";
import app from "../tests/app.ts";

const d1 = setupTestD1();
const { env, member } = setupMembers(d1);
function request(path: string, cookie = "") {
  return app.request(new URL(path, origin).href, { headers: { cookie } }, env());
}
function add(
  owner: string,
  description: string,
  state: StoredState = "listed",
  photo: string | null = "https://example.org/item.jpg",
) {
  return storeItem(d1.db, { owner, description, state, photo, tags: ["雑貨"] });
}

describe("商品の閲覧", () => {
  it("公開状態の異なる商品がある時、みんなの品には本人を含む公開中の未交換品だけが表示されること", async () => {
    const { owner, cookie } = await member();
    await add(owner, "自分の品");
    await add("other", "相手の品<script>");
    await add("other", "秘密の品", "private", "https://example.org/private.jpg");
    await add("other", "交換した品", "exchanged");

    const page = await (await request("/items", cookie)).text();

    expect(page).toContain("自分の品");
    expect(page).toContain("相手の品&lt;script&gt;");
    expect(page).not.toMatch(/秘密の品|交換した品|private.jpg|<script>/u);
    expect(page).not.toContain(owner);
    expect(page).toContain('src="https://example.org/item.jpg"');
  });
  it("自分の品を開いた時、本人の全状態の商品だけが表示されること", async () => {
    const { owner, cookie } = await member();
    await add(owner, "秘密の品", "private", "https://example.org/private.jpg");
    await add(owner, "交換した品", "exchanged");
    await add("other", "相手の品");

    const page = await (await request("/items/mine?owner=other", cookie)).text();

    for (const value of [
      'src="https://example.org/private.jpg"',
      "秘密の品",
      "非公開",
      "交換した品",
      "交換済み",
    ]) {
      expect(page).toContain(value);
    }
    expect(page).not.toContain("相手の品");
  });
  it("品を登録していない人が自分の品を開いた時、決めるマッチの件数がない0件の画面が表示されること", async () => {
    const { cookie } = await member();
    await add("other", "相手の品");

    const response = await request("/items/mine", cookie);

    expect(response.status).toBe(200);
    const page = await response.text();
    expect(page).toContain("登録した品 0件");
    expect(page).not.toContain("あなたが決めるマッチ");
  });
  it.each(["-1", "1.5", "abc", "1000001"])(
    "一覧の開始位置が %s の時、400になること",
    async (offset) => {
      const { cookie } = await member();

      const response = await request("/items?offset=" + offset, cookie);

      expect(response.status).toBe(400);
    },
  );
  it("画像のない既存商品を開いた時、説明と画像未登録の表示が残ること", async () => {
    const { owner, cookie } = await member();
    await add(owner, "古い商品", "listed", null);

    const page = await (await request("/items", cookie)).text();

    expect(page).toContain("古い商品");
    expect(page).toContain("画像未登録");
    expect(page).not.toContain("<img");
  });
  it("検索結果が12件を超える時、次ページに残りの一致商品が表示されること", async () => {
    const { cookie } = await member();
    for (let i = 0; i < 13; i++) {
      await add("other", "book" + i);
    }
    await add("other", "時計");

    const first = await (await request("/items?q=BOOK", cookie)).text();
    const next = await (await request("/items?q=BOOK&offset=12", cookie)).text();

    expect(first.match(/<article>/gu)).toHaveLength(12);
    expect(first).toContain("q=BOOK&amp;offset=12");
    expect(next.match(/<article>/gu)).toHaveLength(1);
    expect(next).not.toMatch(/時計|次のページ/u);
  });
});

describe("未ログインの閲覧", () => {
  it.each(["/items", "/items/mine"])(
    "%s を未認証で開いた時、ログイン画面が表示されること",
    async (path) => {
      await add("other", "登録品");

      const response = await request(path);

      expect(response.headers.get("cache-control")).toBe("no-store");
      const page = await response.text();
      expect(page).toContain("Googleでログイン");
      expect(page).not.toContain("登録品");
    },
  );
});

async function prepareVideo(token: string) {
  return parse(
    object({ captureId: string(), captureUrl: string() }),
    await (await api(env(), token, "prepare_item", {})).json(),
  );
}
function publish(token: string, terms: object = {}, still: Uint8Array | null = null) {
  const input = {
    videoAnalysis: { title: "文庫本", description: "表紙に傷", tags: ["本"] },
    ...terms,
  };
  return finishVideo(env(), token, input, still);
}
function upload(
  url: string,
  bytes = videoBytes,
  mime = "video/mp4",
  still: Uint8Array | null = null,
) {
  return postVideo({ DB: d1.db, PHOTOS: d1.photos }, url, bytes, mime, undefined, still);
}

type Member = Awaited<ReturnType<typeof member>>;
async function exchange(me: Member, partner: Member) {
  const [mine, theirs] = [me, partner].map(({ owner }) => services(d1.db, d1.photos).agent(owner));
  const [give] = await mine!.listItems();
  const [receive] = await theirs!.listItems();
  await mine!.registerInterest({ itemId: give!.id, targetId: receive!.id });
  await theirs!.registerInterest({ itemId: receive!.id, targetId: give!.id });
  const [offer] = await mine!.listProposals();
  for (const side of [mine, theirs]) {
    await side!.respond({ proposalId: offer!.id, decision: "approve" });
  }
  return { receive: { id: receive!.id, video: receive!.video! } };
}

describe("撮影ページ", () => {
  it("撮影リンクを開いた時、そのページだけがカメラとマイクを使えること", async () => {
    const { captureUrl } = await prepareVideo((await member()).token);

    const response = await app.request(captureUrl, {}, env());

    expect(response.headers.get("Permissions-Policy")).toBe(
      "camera=(self), geolocation=(), microphone=(self)",
    );
  });
});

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
  it("希望メモを付けて公開した時、メモは本人だけに表示されること", async () => {
    const owner = await member();
    const other = await member();
    const preference = "高価なものなら相談したい";

    const response = await publish(owner.token, { preference, searchable: true });
    const mine = await (await request("/items/mine", owner.cookie)).text();
    const catalog = await (await request("/items", other.cookie)).text();

    expect(response.status).toBe(200);
    expect(catalog).toContain("<video");
    expect(mine).toContain(preference);
    expect(catalog).toContain("文庫本");
    expect(catalog).not.toContain(preference);
  });
  it("公開せずに登録した時、非公開の品として本人の定期報告に反映されること", async () => {
    const owner = await member();
    const other = await member();
    await publish(owner.token, { preference: "洗濯機が気になる" });

    const report = await (await request("/items/report", owner.cookie)).text();
    const unrelated = await (await request("/items/report", other.cookie)).text();

    expect(report).toContain("非公開の品は、相手を探せません");
    expect(unrelated).toContain("品を登録すると");
    expect((await request("/items/report")).status).toBe(401);
  });
  it("既存の非公開写真がある時、本人だけが閲覧できること", async () => {
    const owner = await member();
    const other = await member();

    await legacyPhoto(owner.owner);
    const page = await (await request("/items/mine", owner.cookie)).text();
    const path = page.match(/src="(\/items\/photos\/[^"]+)"/u)?.[1] ?? "/";
    const photo = await request(path, owner.cookie);
    const denied = await request(path, other.cookie);

    expect(photo.headers.get("content-type")).toBe("image/png");
    expect(new Uint8Array(await photo.arrayBuffer())).toEqual(png);
    expect(denied.status).toBe(404);
  });
  it("登録上限に達した時、確定できず仮動画が期限後に削除されること", async () => {
    const { owner, token } = await member();
    for (let i = 0; i < 20; i++) {
      await add(owner, String(i));
    }
    const response = await publish(token);
    const { id } = parse(
      object({ id: string() }),
      await d1.db.prepare("SELECT id FROM pending_videos").first(),
    );
    await d1.db.prepare("UPDATE item_captures SET expires_at=0").run();
    await services(d1.db, d1.photos).cleanup();
    expect(response.status).toBe(400);
    expect(await d1.photos.get("videos/" + id)).toBeNull();
  });
  it("商品を検索公開した時、他の登録者も写真を閲覧できること", async () => {
    const owner = await member();
    const other = await member();
    await legacyPhoto(owner.owner);
    const actions = services(d1.db, d1.photos).agent(owner.owner);
    const item = (await actions.listItems())[0]!;
    await actions.setVisibility({ itemId: item.id, searchable: true });

    const photo = await request(item.photo!, other.cookie);

    expect(photo.status).toBe(200);
    expect(new Uint8Array(await photo.arrayBuffer())).toEqual(png);
  });
  it("写真付きの商品をAIから削除した時、R2の写真も削除され閲覧できなくなること", async () => {
    const owner = await member();
    await legacyPhoto(owner.owner);
    const item = (await services(d1.db, d1.photos).agent(owner.owner).listItems())[0]!;

    const response = await api(env(), owner.token, "remove_item", { itemId: item.id });

    expect(await response.json()).toEqual({ id: item.id, removed: true });
    expect(await d1.photos.get(item.photo!.slice("/items/photos/".length))).toBeNull();
    expect((await request(item.photo!, owner.cookie)).status).toBe(404);
  });
  it("写真や映像のないファイルを送った時、登録せずに同じリンクで再試行できること", async () => {
    const { token } = await member();
    const { captureUrl: url } = await prepareVideo(token);

    const image = await upload(url, png, "image/png");
    const invalid = await upload(url, png);
    const retried = await upload(url);

    expect(image.status).toBe(415);
    expect(invalid.status).toBe(400);
    expect(retried.status).toBe(201);
  });
  it("同じ動画投稿リンクに同時送信した時、1件だけ保存されること", async () => {
    const { token } = await member();
    const { captureUrl: url } = await prepareVideo(token);
    const before = await d1.photos.list();

    const results = await Promise.all([upload(url), upload(url)]);

    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect((await d1.photos.list()).objects).toHaveLength(before.objects.length + 1);
    expect((await request(url)).status).toBe(410);
  });
  it("投稿リンクが期限切れの時、動画を登録できないこと", async () => {
    const { captureUrl: url } = await prepareVideo((await member()).token);
    await d1.db.prepare("UPDATE item_captures SET expires_at=0").run();

    const response = await upload(url);

    expect(response.status).toBe(410);
  });
  it("交換が成立した時、受け取る人だけが、公開の終わった動画を部分再生できること", async () => {
    const [a, b, other] = [await member(), await member(), await member()];
    await publish(a.token, { searchable: true });
    await publish(b.token, { searchable: true });
    const { id, video: path } = (await exchange(a, b)).receive;
    const watch = "/items/watch/" + id;

    const page = await request(watch, a.cookie);
    const playback = await app.request(
      origin + path,
      { headers: { cookie: a.cookie, Range: "bytes=4-7" } },
      env(),
    );
    const unrelated = await request(path, other.cookie);
    const unrelatedPage = await request(watch, other.cookie);

    expect(await page.text()).toContain(path);
    expect(playback.status).toBe(206);
    expect(playback.headers.get("Content-Range")).toBe("bytes 4-7/" + videoBytes.length);
    expect(await playback.text()).toBe("ftyp");
    expect(unrelated.status).toBe(404);
    expect(unrelatedPage.status).toBe(404);
    expect(await unrelatedPage.text()).toBe("この動画は閲覧できません。");
  });
  it("撮影リンクの到達確認をHEADで受けた時、リンクが使えることを返し撮影は続けられること", async () => {
    const { captureUrl } = await prepareVideo((await member()).token);

    const probe = await app.request(captureUrl, { method: "HEAD" }, env());
    const sent = await upload(captureUrl);

    expect(probe.status).toBe(200);
    expect(sent.status).toBe(201);
  });
  it("動画を送った端末の接続が切れても、保存か後始末が終わるまで処理を続けること", async () => {
    const { captureUrl } = await prepareVideo((await member()).token);
    const waitUntil = vi.fn<(work: Promise<unknown>) => void>();

    await app.request(
      captureUrl,
      { method: "POST", headers: { "content-type": "image/png" }, body: png },
      env(),
      { waitUntil, passThroughOnException: () => {}, props: {} },
    );

    expect(await waitUntil.mock.calls[0]?.[0]).toMatchObject({ status: 415 });
  });
  it("出品者が動画付きの品を削除した時、元動画も削除されること", async () => {
    const owner = await member();
    const { id } = parse(object({ id: string() }), await (await publish(owner.token)).json());

    const before = await request("/items/videos/" + id, owner.cookie);
    await api(env(), owner.token, "remove_item", { itemId: id });

    expect(new Uint8Array(await before.arrayBuffer())).toEqual(videoBytes);
    expect(await d1.photos.get("videos/" + id)).toBeNull();
  });
});

async function publishWithStill(token: string, terms: object = {}) {
  const response = await publish(token, terms, stillBytes);
  return parse(object({ id: string(), photo: string(), video: string() }), await response.json());
}
const stored = async () => (await d1.photos.list()).objects.map(({ key }) => key);

function revalidate(path: string, cookie: string, ifNoneMatch: string) {
  return app.request(origin + path, { headers: { cookie, "If-None-Match": ifNoneMatch } }, env());
}
async function shownStill(terms: object = {}) {
  const owner = await member();
  const { id, photo } = await publishWithStill(owner.token, terms);
  const tag = (await request(photo, owner.cookie)).headers.get("ETag") ?? "";
  return { owner, id, photo, tag };
}

const failingDelete = async () => {
  throw new Error("R2 is unavailable");
};

describe("動画の静止画", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("静止画を添えて撮影した時、動画と静止画が別々に保存され、自分の品では再生まで動画を読み込まないこと", async () => {
    const { token, cookie } = await member();

    const item = await publishWithStill(token);

    const [video, photo, mine, watch] = await Promise.all([
      request(item.video, cookie),
      request(item.photo, cookie),
      request("/items/mine", cookie),
      request("/items/watch/" + item.id, cookie),
    ]);
    expect(new Uint8Array(await video.arrayBuffer())).toEqual(videoBytes);
    expect(new Uint8Array(await photo.arrayBuffer())).toEqual(stillBytes);
    expect(photo.headers.get("Content-Type")).toBe("image/jpeg");
    const [list, player] = [await mine.text(), await watch.text()];
    expect(list).toContain(`poster="${item.photo}"`);
    expect(list).toContain('preload="none"');
    expect(player).toContain(`poster="${item.photo}"`);
    expect(player).toContain('preload="metadata"');
  });
  it("静止画なしで撮影した時、今までどおり動画だけの品として登録されること", async () => {
    const { token, cookie } = await member();

    const response = await publish(token);

    expect(await response.json()).toMatchObject({ photo: null, video: expect.any(String) });
    const page = await (await request("/items/mine", cookie)).text();
    expect(page).toContain("<video");
    expect(page).toContain('preload="metadata"');
    expect(page).not.toContain("poster=");
  });
  it("交換が成立した時、動画と静止画を受け取る人だけが見られ、無関係の人は見られないこと", async () => {
    const [me, partner, stranger] = [await member(), await member(), await member()];
    await publish(me.token, { searchable: true });
    const { photo, video } = await publishWithStill(partner.token, { searchable: true });
    await exchange(me, partner);
    const statuses = (cookie = "") =>
      Promise.all([photo, video].map(async (path) => (await request(path, cookie)).status));

    const [received, unrelated, signedOut] = await Promise.all([
      statuses(me.cookie),
      statuses(stranger.cookie),
      statuses(),
    ]);

    expect(received).toEqual([200, 200]);
    expect(unrelated).toEqual([404, 404]);
    expect(signedOut).toEqual([404, 404]);
  });
  it("静止画を見せた時、見た人の端末だけに5分間残し、見せられない時は残さないこと", async () => {
    const [owner, stranger] = [await member(), await member()];
    const { photo } = await publishWithStill(owner.token);

    const shown = await request(photo, owner.cookie);
    const denied = await request(photo, stranger.cookie);

    expect(shown.headers.get("Cache-Control")).toBe("private, max-age=300");
    expect(shown.headers.get("Vary")).toBe("Cookie");
    expect(denied.headers.get("Cache-Control")).toBe("no-store");
  });
  it.each([
    { name: "同じタグ", header: (tag: string) => tag },
    { name: "弱いタグ", header: (tag: string) => "W/" + tag },
    { name: "同じタグを含む一覧", header: (tag: string) => `"other", W/${tag}` },
  ])("手元の静止画を$nameで確かめた時、本体を送らず304を返すこと", async ({ header }) => {
    const { owner, id, photo, tag } = await shownStill();

    const response = await revalidate(photo, owner.cookie, header(tag));

    expect(tag).toBe(`"${id}"`);
    expect(response.status).toBe(304);
    expect((await response.arrayBuffer()).byteLength).toBe(0);
    expect(response.headers.get("ETag")).toBe(tag);
    expect(response.headers.get("Cache-Control")).toBe("private, max-age=300");
    expect(response.headers.get("Vary")).toBe("Cookie");
  });
  it.each([
    { name: "違うタグ", header: () => `"other"` },
    { name: "引用符のないタグ", header: (tag: string) => tag.slice(1, -1) },
    { name: "閉じていないタグ", header: (tag: string) => tag.slice(0, -1) },
    { name: "区切りだけの値", header: () => ",,W/," },
  ])("手元の静止画を$nameで確かめた時、静止画を送り直すこと", async ({ header }) => {
    const { owner, photo, tag } = await shownStill();

    const response = await revalidate(photo, owner.cookie, header(tag));

    expect(response.status).toBe(200);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(stillBytes);
  });
  it("見せた後に品が非公開になった時、同じタグで確かめても404を返すこと", async () => {
    const { owner, id, photo } = await shownStill({ searchable: true });
    const other = await member();
    const tag = (await request(photo, other.cookie)).headers.get("ETag")!;
    await api(env(), owner.token, "set_visibility", { itemId: id, searchable: false });

    const response = await revalidate(photo, other.cookie, tag);

    expect(response.status).toBe(404);
  });
  it("ログアウトした後、同じタグで確かめても404を返すこと", async () => {
    const { owner, photo, tag } = await shownStill();
    await app.request(
      origin + "/logout",
      { method: "POST", headers: { cookie: owner.cookie, origin } },
      env(),
    );

    const response = await revalidate(photo, owner.cookie, tag);

    expect(response.status).toBe(404);
  });
  it("見られない人が正しいタグで確かめた時、404を返すこと", async () => {
    const { photo, tag } = await shownStill();
    const stranger = await member();

    const response = await revalidate(photo, stranger.cookie, tag);

    expect(response.status).toBe(404);
  });
  it("品を削除した時、動画も静止画も消えること", async () => {
    const { token } = await member();
    const { id } = await publishWithStill(token);
    const before = await stored();

    await api(env(), token, "remove_item", { itemId: id });

    expect(before).toEqual(expect.arrayContaining([id, "videos/" + id]));
    const after = await stored();
    expect(after).not.toContain(id);
    expect(after).not.toContain("videos/" + id);
  });
  it("品の削除中にR2の削除が失敗した時、削除は成功と返し、次の定期実行で動画も静止画も消えること", async () => {
    const { token } = await member();
    const { id } = await publishWithStill(token);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await app.request(
      origin + "/api/remove_item",
      {
        method: "POST",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ itemId: id }),
      },
      { ...env(), PHOTOS: { delete: failingDelete } },
    );
    const left = await stored();
    await runSchedule(env());

    expect(await response.json()).toEqual({ id, removed: true });
    expect(log).toHaveBeenCalledWith("Media removal failed", expect.any(Error));
    expect(left).toEqual(expect.arrayContaining([id, "videos/" + id]));
    const after = await stored();
    expect(after).not.toContain(id);
    expect(after).not.toContain("videos/" + id);
  });
  it("登録しないまま期限が切れた時、動画も静止画も消えること", async () => {
    const { captureUrl } = await prepareVideo((await member()).token);
    const before = await stored();
    await upload(captureUrl, videoBytes, "video/mp4", stillBytes);
    const uploaded = await stored();
    await d1.db.prepare("UPDATE item_captures SET expires_at=0").run();

    await services(d1.db, d1.photos).cleanup();

    expect(uploaded).toHaveLength(before.length + 2);
    expect(await stored()).toEqual(before);
  });
  it.each([
    { name: "JPEGではない静止画を送った時", still: videoBytes },
    {
      name: "1MBを超える静止画を送った時",
      still: new Uint8Array([...stillBytes, ...new Uint8Array(1_000_000)]),
    },
    { name: "動画がなく静止画だけを送った時", still: stillBytes, video: new Uint8Array() },
  ])("$name、何も保存せず、同じリンクで送り直せること", async ({ still, video = videoBytes }) => {
    const { captureUrl } = await prepareVideo((await member()).token);
    const before = await stored();

    const rejected = await upload(captureUrl, video, "video/mp4", still);

    expect(rejected.ok).toBe(false);
    expect(await stored()).toEqual(before);
    expect((await upload(captureUrl)).status).toBe(201);
  });
  it("映像のない動画に静止画を添えた時、静止画も残らないこと", async () => {
    const { captureUrl } = await prepareVideo((await member()).token);
    const before = await stored();

    const rejected = await upload(captureUrl, new Uint8Array(64), "video/mp4", stillBytes);

    expect(rejected.status).toBe(400);
    expect(await stored()).toEqual(before);
  });
  it("一覧に動画が並ぶ時、画面の外の動画は近づくまで読み込まないこと", async () => {
    const { token, cookie } = await member();
    await publish(token, { searchable: true });

    const pages = await Promise.all(
      ["/items", "/items/mine"].map(async (path) => (await request(path, cookie)).text()),
    );

    for (const page of pages) {
      expect(page).toMatch(/<video[^>]* loading="lazy"/u);
    }
  });
});

async function start(token: string) {
  const { captureId, captureUrl } = await prepareVideo(token);
  await upload(captureUrl);
  return { captureId };
}
async function issue(token: string, input: { captureId: string }) {
  return parse(
    object({ videoUrl: string() }),
    await (await api(env(), token, "get_capture_video", input)).json(),
  ).videoUrl;
}
describe("動画を確認してから会話で登録", () => {
  const draft = { videoAnalysis: { title: "カメラ", description: "角に傷", tags: ["カメラ"] } };
  it("撮影を確定した時、接続元だけが元動画のURLを発行でき、動画取得前は登録案を作れないこと", async () => {
    const { token } = await member(),
      other = await member();
    const input = await start(token);
    const denied = await api(env(), other.token, "get_capture_video", input);
    const old = await issue(token, input);
    const url = await issue(token, input);
    const early = await api(env(), token, "review_item", { ...input, ...draft });
    const video = await request(url);
    await d1.db.prepare("UPDATE pending_videos SET valid_until=0").run();
    expect(denied.status).toBe(400);
    expect(early.status).toBe(400);
    expect((await request(old)).status).toBe(404);
    expect(new Uint8Array(await video.arrayBuffer())).toEqual(videoBytes);
    expect((await request(url)).status).toBe(404);
    expect(await (await api(env(), token, "list_items", {})).json()).toEqual([]);
  });
  it("確認案を修正した時、同意した最新版だけを一度登録でき、解析URLが失効すること", async () => {
    const { token } = await member();
    const input = await start(token);
    const url = await issue(token, input);
    await (await request(url)).arrayBuffer();
    const review = async (title: string) =>
      parse(
        object({ confirmationId: string() }),
        await (
          await api(env(), token, "review_item", {
            ...input,
            videoAnalysis: { ...draft.videoAnalysis, title },
          })
        ).json(),
      );
    const first = await review("カメラ");
    const final = await review("一眼レフ");
    const register = (version: object, confirmed: boolean) =>
      api(env(), token, "register_item", { ...input, ...version, confirmed });
    const stale = await register(first, true);
    const declined = await register(final, false);
    const before = await (await api(env(), token, "list_items", {})).json();
    const results = await Promise.all([register(final, true), register(final, true)]);
    expect(stale.status).toBe(400);
    expect(declined.status).toBe(400);
    expect(before).toEqual([]);
    expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 400]);
    expect(await (await api(env(), token, "list_items", {})).json()).toMatchObject([
      { title: "一眼レフ", status: "private" },
    ]);
    expect((await request(url)).status).toBe(404);
    expect(await d1.db.prepare("SELECT id FROM pending_videos").first()).toBeNull();
  });
});
