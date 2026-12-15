// ローカルで動作確認できる状態を用意する。何度実行しても同じ状態に戻る。
//
// ChatGPTやMuseはlocalhostに届かず、出品には撮影とAIによる動画の確認が要る。
// そこで、あなた（開発者）の品の出品だけをこのスクリプトが代行する。本番と同じWorkerに
// 同じHTTPリクエストを送るため、SQLで直接作ったデータと違い、仕様の変更に追従する。
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { array, nullable, object, parse, string } from "valibot";

import { services } from "../src/composition.ts";
import worker from "../src/index.ts";
import { STATE_DIRECTORY, withLocalBindings } from "./local/bindings.ts";
import { partnerCount, partnerStatements } from "./partners.ts";

// 鍵はD1にダイジェストしか残らないため、D1と同じ場所に控える。D1を作り直すと一緒に消える。
const KEY_FILE = STATE_DIRECTORY + "/developer-key";
// 映像と音声を含む3秒のテストパターン。
const SAMPLE_VIDEO = join(import.meta.dirname, "local/sample.webm");

// あなたの品。交換相手のダミーの品（scripts/partners.ts）と循環するように選んでいる。
const listings = [
  {
    // 2人の循環: 本を渡してカメラを受け取る
    videoAnalysis: {
      title: "文庫本の5冊セット",
      description: "ミステリー小説の文庫本5冊。カバーに少し日焼けがある",
      tags: ["本", "小説"],
    },
    preference: "フィルムカメラを始めてみたい",
    alternatives: [["カメラ"]],
  },
  {
    // 3人の循環: ゲームをケトルの持ち主へ、ケトルを双眼鏡の持ち主へ、双眼鏡を自分へ
    videoAnalysis: {
      title: "携帯ゲーム機",
      description: "携帯ゲーム機の本体と充電器。画面に細かい傷がある",
      tags: ["ゲーム", "ゲーム機"],
    },
    preference: "野鳥を見に行きたい",
    alternatives: [["双眼鏡"]],
  },
];

await withLocalBindings(async (env) => {
  const video = await readFile(SAMPLE_VIDEO);
  const request = (url: string, init?: RequestInit) => worker.request(url, init, env);

  // AIの役: 鍵で認証して操作を呼ぶ（POST /api/<ツール名>）。
  function connect(key: string) {
    return async (tool: string, input: object = {}) => {
      const response = await request("/api/" + tool, {
        method: "POST",
        headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!response.ok) {
        throw new Error(`${tool}: ${response.status} ${await response.text()}`);
      }
      return response.json();
    };
  }
  type Call = ReturnType<typeof connect>;

  // 控えた鍵が今のD1で通ればそれを使い、通らなければ新しい利用者として始める。
  async function developerKey() {
    const stored = await readFile(KEY_FILE, "utf8").catch(() => null);
    if (stored !== null) {
      const response = await request("/api/list_items", {
        method: "POST",
        headers: { Authorization: "Bearer " + stored },
        body: "{}",
      });
      if (response.ok) {
        return stored;
      }
    }
    const { muse } = await services(env.DB).onboarding.signUp();
    await writeFile(KEY_FILE, muse, { mode: 0o600 });
    return muse;
  }

  // 出品の一連の流れ。撮影リンクの発行、撮影の確定、AIによる動画の確認、同意後の登録。
  async function list(call: Call, listing: (typeof listings)[number]) {
    const { captureId, captureUrl } = parse(
      object({ captureId: string(), captureUrl: string() }),
      await call("prepare_item"),
    );
    // 本人の役: 撮影画面が録画を送る。
    const upload = await request(captureUrl, {
      method: "POST",
      headers: { "Content-Type": "video/webm", "Content-Length": String(video.length) },
      body: video,
    });
    if (!upload.ok) {
      throw new Error(`${captureUrl}: ${upload.status} ${await upload.text()}`);
    }
    const { videoUrl } = parse(
      object({ videoUrl: string() }),
      await call("get_capture_video", { captureId }),
    );
    await (await request(videoUrl)).arrayBuffer();
    const { confirmationId } = parse(
      object({ confirmationId: string() }),
      await call("review_item", { captureId, ...listing, searchable: true }),
    );
    await call("register_item", { captureId, confirmationId, confirmed: true });
  }

  await env.DB.batch(
    partnerStatements().map(({ sql, params }) => env.DB.prepare(sql).bind(...params)),
  );
  const key = await developerKey();
  const call = connect(key);
  const items = parse(array(object({ title: nullable(string()) })), await call("list_items"));
  for (const listing of listings) {
    if (!items.some((item) => item.title === listing.videoAnalysis.title)) {
      await list(call, listing);
    }
  }
  await services(env.DB).findExchanges();
  const proposals = parse(array(object({ status: string() })), await call("list_proposals"));
  const pending = proposals.filter((proposal) => proposal.status === "pending").length;

  process.stdout.write(`ローカルで動作確認できる状態を用意しました。

  あなたの品    ${listings.map((listing) => listing.videoAnalysis.title).join("、")}
  交換相手の品  ${partnerCount}件（ダミーの利用者）
  交換の提案    回答待ち${pending}件

pnpm dev を起動し、表示されたURL（以下は http://localhost:5173 の場合）で確認します。

  画面    http://localhost:5173/items/mine を開き、次の鍵でログインする
          ${key}
  AI      MCPクライアントを http://localhost:5173/mcp に接続する（Authorization: Bearer <鍵>）
          例: claude mcp add --transport http swap-item-local http://localhost:5173/mcp --header "Authorization: Bearer ${key}"
  HTTP    curl http://localhost:5173/api/list_proposals -d '{}' -H "Authorization: Bearer $(cat ${KEY_FILE})"

定期探索（15分ごと）をすぐ実行するには pnpm match:local、最初からやり直すには ${STATE_DIRECTORY} を削除して pnpm local を実行します。
`);
});
