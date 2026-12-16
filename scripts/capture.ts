// 実際にカメラで撮影して、品をローカルに出品する。pnpm local と pnpm dev のあとに実行する。
//
// 撮影は本物の撮影画面で行い、AIが担う残りの手順（撮影リンクの発行、動画の取得、
// 登録案の作成、同意後の登録）は、あなたがターミナルで答えながらこのスクリプトが進める。
// 起動中の pnpm dev にHTTPで送るため、ChatGPTやMuseが呼ぶのと同じ経路を通る。
import { readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { number, object, parse, string } from "valibot";

import { connect, KEY_FILE } from "./local/api.ts";

const { values } = parseArgs({
  options: { origin: { type: "string", default: "http://localhost:5173" } },
});
const origin = new URL(values.origin).origin;
// 撮影の確定を待つ間隔。
const POLL_MS = 2000;

const key = await readFile(KEY_FILE, "utf8").catch(() => null);
if (key === null) {
  fail("鍵がありません。先に pnpm local を実行してください。");
}
if (!(await fetch(origin + "/health").catch(() => null))?.ok) {
  fail(`${origin} に接続できません。別のターミナルで pnpm dev を起動してください。`);
}
const { send, call } = connect((path, init) => fetch(origin + path, init), key);
const terminal = createInterface({ input: process.stdin, output: process.stdout });

// 1. 撮影リンクを発行する。
const { captureId, captureUrl, expiresAt } = await call(
  "prepare_item",
  object({ captureId: string(), captureUrl: string(), expiresAt: number() }),
);
print(`
撮影リンクを発行しました。ブラウザで開き、撮影して「送る」を押してください。

  ${captureUrl}

有効期限は ${new Date(expiresAt).toLocaleTimeString("ja-JP")} までです。撮影を待っています…`);

// 2. 撮影が確定するまで待ち、AIと同じく元動画を最後まで取得する。
const videoUrl = await waitForVideo();
const video = await fetch(videoUrl);
const bytes = (await video.arrayBuffer()).byteLength;
print(`
動画を受け取りました（${video.headers.get("Content-Type")}、${size(bytes)}）。
AIの代わりに、撮った品を説明してください。`);

// 3. 登録案を作る。AIが動画と会話から作る内容を、あなたが入力する。
const title = await ask("品名", { required: true });
const description = await ask("説明（外観・付属品・傷など）", { required: true });
const tags = words(await ask("タグ（空白か読点で区切る。例: 本 小説）", { required: true }));
const wanted = await ask(
  "交換したい物のタグ（いずれか1つでよい候補は / で区切る。例: カメラ 美品 / 双眼鏡。空なら下書き）",
);
const alternatives = wanted
  ? wanted
      .split("/")
      .map(words)
      .filter((group) => group.length)
  : [];
const searchable = alternatives.length > 0 && (await confirm("みんなの商品に公開しますか", false));

const review = await send("review_item", {
  captureId,
  videoAnalysis: { title, description, tags },
  ...(alternatives.length ? { alternatives, searchable } : null),
});
if (!review.ok) {
  fail(`登録案を保存できませんでした: ${await review.text()}`);
}
const { confirmationId } = parse(object({ confirmationId: string() }), await review.json());

// 4. 本人の同意を得てから登録する。
print(`
  品名      ${title}
  説明      ${description}
  タグ      ${tags.join("、")}
  希望      ${alternatives.length ? alternatives.map((group) => group.join(" ")).join(" または ") : "なし（下書き）"}
  公開範囲  ${searchable ? "みんなの商品に公開" : "非公開"}。撮影した動画は音声ごと掲載されます。`);
if (!(await confirm("この内容で登録しますか", true))) {
  fail("登録しませんでした。撮影からやり直すには、もう一度 pnpm capture を実行してください。");
}
const item = await call("register_item", object({ title: string(), status: string() }), {
  captureId,
  confirmationId,
  confirmed: true,
});
terminal.close();
print(`
「${item.title}」を登録しました（${item.status}）。
  ${origin}/items/mine で確認できます。交換の提案を探すには pnpm match:local を実行します。`);

async function waitForVideo() {
  // 撮影前の get_capture_video は失敗する。成功するか、リンクの期限が切れるまで待つ。
  while (Date.now() < expiresAt) {
    const response = await send("get_capture_video", { captureId });
    if (response.ok) {
      return parse(object({ videoUrl: string() }), await response.json()).videoUrl;
    }
    await sleep(POLL_MS);
  }
  return fail("撮影リンクの期限が切れました。もう一度 pnpm capture を実行してください。");
}

async function ask(label: string, { required = false } = {}): Promise<string> {
  const answer = (await terminal.question(`${label}: `)).trim();
  return answer || !required ? answer : ask(label, { required });
}

async function confirm(label: string, yes: boolean) {
  const answer = (await terminal.question(`${label} [${yes ? "Y/n" : "y/N"}]: `)).trim();
  return answer ? /^y/iu.test(answer) : yes;
}

function size(bytes: number) {
  return bytes < 1_000_000
    ? `${Math.ceil(bytes / 1000)} KB`
    : `${(bytes / 1_000_000).toFixed(1)} MB`;
}

function words(text: string) {
  return text.split(/[\s、,]+/u).filter(Boolean);
}

function print(text: string) {
  process.stdout.write(text + "\n");
}

function fail(message: string): never {
  process.stderr.write(message + "\n");
  process.exit(1);
}
