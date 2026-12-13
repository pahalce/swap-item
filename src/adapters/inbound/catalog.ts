import type { MatchingReport } from "../../modules/matching/domain.ts";
import { html, raw } from "hono/html";
import type { InferOutput } from "valibot";
import type { inventoryItem, prepareItem } from "../../modules/item/domain.ts";

type Item = Pick<OwnItem, "id" | "description" | "tags" | "photo">;
type OwnItem = InferOutput<typeof inventoryItem>;

const styles = `
*{box-sizing:border-box}
body{margin:0;color:#1d342f;background:#f8f9f6;font:15px/1.65 system-ui,"Hiragino Sans",sans-serif}
a{color:#166950;text-underline-offset:4px}
header{background:white;border-bottom:1px solid #dfe6df}
.bar,main{max-width:1200px;margin:auto;padding:0 30px}
.bar,nav,.heading,.brand,.search,.status,footer{display:flex;align-items:center}
.bar{gap:56px;min-height:60px}.bar:has(>span.end){padding-block:12px;gap:10px}.bar>span.end{color:#50635a;font-size:13px}
.brand{gap:9px;font-size:23px;font-weight:750;letter-spacing:-1px;text-decoration:none}
.brand svg{background:#166950;color:white;border-radius:11px;padding:6px;width:36px;height:36px}
nav{gap:30px}
nav a{padding:23px 2px 20px;border-bottom:3px solid transparent;font-weight:600;color:#64716b;text-decoration:none}
nav a:hover,nav [aria-current]{border-color:#197455;color:#166950}
.end{margin-left:auto;display:flex;align-items:center;gap:20px}
.end a,.end button{font-size:13px;color:#50635a;text-decoration:none}
button,input{font:inherit;color:inherit}
button{cursor:pointer;border:0;background:transparent;padding:0}
.end button{border-left:1px solid #dce2dd;padding-left:20px}
.end a:hover,.end button:hover{text-decoration:underline}
main{padding-bottom:64px}
.heading,footer{justify-content:space-between;gap:16px;margin:44px 0 26px}
h1{font-size:30px;letter-spacing:.02em;margin:0}
p{margin:4px 0;color:#607069;font-size:14px}
.search{background:white;border:1px solid #ccd8cf;border-radius:12px;padding:5px 5px 5px 15px;gap:10px;color:#63776c}
input{min-width:0;border:0;background:white;padding:6px;width:215px;font-size:14px}
.primary{background:#166950;color:white;border-radius:8px;padding:8px 20px;font-weight:bold;font-size:14px}
.primary:hover{background:#10523e}
.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:22px}
article,details.panel{margin:0 0 24px;padding:18px 22px}summary{cursor:pointer;color:#166950;font-weight:bold}details form{margin-top:16px}
.panel{border-radius:17px;border:1px solid #dee5de;background:white;overflow:hidden;overflow-wrap:anywhere;box-shadow:0 2px 4px #1f452608}
.photo{width:100%;aspect-ratio:3/2;display:grid;place-items:center;background:#edf1ed;color:#607069}
.photo img{display:block;width:100%;height:100%;object-fit:cover;min-height:0;min-width:0}
.info{padding:18px 20px 21px}
h2{font-size:16px;line-height:1.65;margin:0 0 13px;white-space:pre-line}
.tags{display:flex;flex-wrap:wrap;gap:6px}
.tags span,.status{font-size:12px;background:#f1f4f0;border-radius:7px;padding:4px 10px;color:#496057;max-width:100%}
.status{width:fit-content;font-weight:bold;gap:6px;margin-bottom:12px}
.status:before{content:"";height:7px;width:7px;background:currentColor;border-radius:50%}
.live{color:#106345;background:#def3e8}
.pending{color:#925000;background:#fff0d6}
.condition{margin-top:18px;border-top:1px solid #e4e9e4;padding-top:14px;font-size:14px}
.condition small:not(:first-child){margin-top:12px}
.condition small{display:block;color:#61776e;margin-bottom:4px}
.panel{padding:32px;max-width:520px;margin:64px auto}
.panel input{display:block;width:100%;border:1px solid #bbcabe;padding:12px;border-radius:8px;margin:10px 0 20px}
.panel form{margin-top:24px}
[role=alert]{color:#a32716}
.grid article{border:1px solid #dee5de;background:white;border-radius:16px;overflow:hidden;overflow-wrap:anywhere;padding:0;margin:0}
.notice{color:#10523e;font-weight:bold;overflow-wrap:anywhere;margin-bottom:18px}
.report{background:#e3f2e9;border:1px solid #c7e2d1;border-radius:16px;padding:20px 24px;margin-bottom:20px}
.report-head{display:flex;justify-content:space-between;flex-wrap:wrap;align-items:center}
.report h2{margin:0;color:#10523e}.report p,.report small{color:#365d4c}
dl{display:flex;flex-wrap:wrap;gap:14px;margin:16px 0}
dl div{flex:1;min-width:108px}dt{font-size:13px}dd{margin:0;font-size:26px;font-weight:bold}dd small{font-size:13px}
details.registration{max-width:none;margin:0 0 24px;padding:20px 24px}
.registration form{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:28px;margin-top:20px}
.registration label{display:block;margin-top:15px;font-size:14px;font-weight:600}
.registration input,.registration textarea{margin:5px 0 8px;padding:9px;font:400 14px system-ui;color:inherit}
.registration textarea{width:100%;border:1px solid #bbcabe;border-radius:8px;display:block;resize:vertical}
.registration input[type=checkbox]{display:inline;width:auto;margin-right:6px;accent-color:#166950}
.registration video,#preview{width:100%;max-height:280px;object-fit:contain;border-radius:8px}
.registration button{margin-top:14px}
.registration [role=status]{grid-column:1/-1;color:#166950;font-weight:bold}
.registration [role=status]:empty{display:none}
@media(max-width:960px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}.bar{gap:28px}.heading{flex-wrap:wrap}}
@media(max-width:730px){.bar,main{padding-inline:18px}.bar{flex-wrap:wrap;gap:0;padding-top:12px}.brand{font-size:20px}nav{order:3;width:100%;gap:24px}nav a{padding:15px 0 10px;font-size:14px}.end{gap:12px}.end button{padding-left:12px}.heading{margin:26px 0 20px}h1{font-size:25px}.search{width:100%}.search input{flex:1;font-size:16px}.panel{padding:22px;margin:28px auto}}
@media(max-width:560px){.grid{grid-template-columns:1fr;gap:16px}}
`;

function layout(title: string, body: unknown, loggedIn: boolean | "capture" = true) {
  const link = (path: string, label: string) =>
    html`<a href="${path}" ${title === label ? html`aria-current="page"` : ""}>${label}</a>`;
  return html`<!doctype html>
    <html lang="ja">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        <title>${title} | swap-item</title>
        <style>${raw(styles)}</style>
      </head>
      <body>
        <header>
          <div class="bar">
            <a class="brand" href="/items"
              ><svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2.2"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M3 8h17l-5-5M21 16H4l5 5" /></svg
              >swap-item</a
            >
            ${
              loggedIn === "capture"
                ? html`<span class="end">商品写真の登録</span>`
                : html`<nav>
                      ${link("/items", "みんなの商品")}${link("/items/mine", "自分の商品")}
                    </nav>
                    <div class="end">
                      <a href="/guide">使い方</a
                      >${loggedIn ? html`<form method="post" action="/items/logout"><button>ログアウト</button></form>` : ""}
                    </div>`
            }
          </div>
        </header>
        <main>${body}</main>
      </body>
    </html>`;
}

export function loginPage(path: string, invalid = false) {
  const title = path === "/items" ? "みんなの商品" : "自分の商品";
  return layout(
    title,
    html`<section class="panel">
      <h1>${title}</h1>
      <p>登録時に発行された鍵でログインすると、30分間、両方の一覧を閲覧できます。</p>
      <form method="post" action="${path}">
        <label for="key">ChatGPT用の接続URL または Muse用の鍵</label>
        <input type="password" id="key" name="key" required autocomplete="off" />
        ${invalid ? html`<p role="alert">鍵を確認できませんでした。接続情報をもう一度入力してください。</p>` : ""}
        <button class="primary">ログイン</button>
      </form>
      <p>初めての方は<a href="/guide">使い方ガイド</a>へ</p>
    </section>`,
    false,
  );
}

function status(item: OwnItem) {
  if (item.exchanged) {
    return html`<span class="status">交換済み</span>`;
  }
  if (!item.criteria) {
    return html`<span class="status pending">条件未設定</span>`;
  }
  return item.searchable
    ? html`<span class="status live">探索対象 · 検索公開中</span>`
    : html`<span class="status">探索対象 · 検索非公開</span>`;
}

function card(item: Item | OwnItem) {
  const own = "criteria" in item ? item : null;
  return html`<article>
    <div class="photo">
      ${item.photo ? html`<img src="${item.photo}" alt="${item.tags.join("・")}の写真" loading="lazy" referrerpolicy="no-referrer" width="900" height="600" />` : "画像未登録"}
    </div>
    <div class="info">
      ${own ? status(own) : ""}
      <h2>${item.description ?? item.tags.join("・")}</h2>
      <div class="tags">${item.tags.map((tag) => html`<span>${tag}</span>`)}</div>
      ${own ? html`<div class="condition">${own.preference ? html`<small>希望メモ（自分用）</small>${own.preference}` : ""}<small>探索条件</small>${own.criteria?.map((group) => group.join(" ＋ ")).join(" または ") ?? "未設定 · AIに希望を伝えて探索を始めましょう"}</div>` : ""}
    </div>
  </article>`;
}

export function reportPanel(report: MatchingReport | null) {
  if (!report) {
    return html`<h2>マッチングレポート</h2>
      <p>初回の集計を待っています。15分ごとに状況をお知らせします。</p>`;
  }
  const time = new Date(report.checkedAt).toLocaleString("ja-JP", {
    timeZone: "Asia/Tokyo",
    dateStyle: "short",
    timeStyle: "short",
  });
  const stats = [
    ["探索対象", report.searching],
    ["条件未設定", report.drafts],
    ["あなたの回答待ち", report.unanswered],
    ["相手の回答待ち", report.waiting],
    ["交換済み", report.exchanged],
  ];
  return html`<div class="report-head">
      <h2>マッチングレポート</h2>
      <small>${time}（日本時間）集計 · 15分ごと</small>
    </div>
    <dl>
      ${stats.map(
        ([label, value]) =>
          html`<div>
            <dt>${label}</dt>
            <dd>${value}<small> 件</small></dd>
          </div>`,
      )}
    </dl>
    <p>
      ${report.unanswered ? "確認が必要な提案があります。AIに「交換の提案を見せて」と伝えてください。" : report.waiting ? "あなたは承認済みです。全員が承認すると交換が成立します。" : report.searching ? "回答待ちの提案はありません。次の探索でまた相手を探します。" : "現在、探索対象の品はありません。"}
    </p>
    ${report.drafts ? html`<p>条件未設定の品は探索が始まっていません。AIに「希望メモをもとに交換条件を相談したい」と伝えてください。</p>` : ""}`;
}

function photoFields() {
  return html`
    <div>
      <h2>差し出す品を撮影</h2>
      <p>
        明るい場所で、全体 → 傷や汚れ →
        動く様子の順に10〜20秒ほど撮ってください。顔や住所の映り込みにご注意ください。
      </p>
      <label>動画を撮る・選ぶ（任意）<input id="clip" type="file" accept="video/*" /></label>
      <div id="editor" hidden>
        <video controls muted playsinline></video>
        <button type="button" id="capture" class="primary">この場面を商品写真にする</button>
      </div>
      <p>動画は端末内で処理し、選んだ1枚だけを送信します。写真を直接選んでも登録できます。</p>
      <label
        >商品写真（JPEG・PNG・WebP）<input
          required
          type="file"
          name="photo"
          accept="image/jpeg,image/png,image/webp"
      /></label>
      <img hidden id="preview" alt="登録する商品写真の確認" />
      <p>1 MBを超える写真は縮小します。位置情報は事前に削除してください。</p>
    </div>
  `;
}

export function capturePage(draft: InferOutput<typeof prepareItem>, nonce: string, error = "") {
  const criteria = draft.alternatives?.map((group) => group.join(" ＋ ")).join(" または ");
  return layout(
    "商品写真を追加",
    html`<section class="panel registration">
      <span class="status live">会話から入力済み</span>
      <h1>${draft.tags.join("・")}</h1>
      ${draft.description ? html`<p>${draft.description}</p>` : ""}
      <div class="condition">
        <small>交換の希望</small>${draft.preference ?? criteria ?? "あとでAIと相談"}
        <small>送信後の状態</small>
        ${criteria ? html`${criteria} を探索 · ${draft.searchable ? "写真・説明・タグを検索公開" : "検索非公開（提案相手には表示）"}` : "下書き保存 · 条件を決めるまで探索は始まりません"}
      </div>
      <p>内容を変えたいときは、送信せずに元のチャットで伝えてください。</p>
      ${error ? html`<p role="alert">${error}</p>` : ""}
      <form method="post" enctype="multipart/form-data">
        ${photoFields()}
        <button type="submit" class="primary">この写真で登録する</button>
        <p role="status"></p>
      </form>
      <script nonce="${nonce}">
        ${raw(inventoryScript)};
      </script>
    </section>`,
    "capture",
  );
}

export function captureDone(searching: boolean) {
  return layout(
    "登録完了",
    html`<section class="panel">
      <h1>登録しました</h1>
      <p>
        ${searching ? "次の自動探索から対象になります。" : "下書きに保存しました。元のチャットで交換の希望を相談しましょう。"}
      </p>
      <p>
        元のチャットに戻り「登録できたよ。毎朝9時にマッチング状況を教えて」のように伝えてください。
      </p>
    </section>`,
    "capture",
  );
}

export function inventoryPage(
  items: Array<OwnItem>,
  nonce: string,
  report: MatchingReport | null,
  { error, registered }: { error?: string; registered?: string } = {},
) {
  const title = "自分の商品";
  const saved = items.find((item) => item.id === registered && !item.exchanged);
  return layout(
    title,
    html`<div class="heading">
        <div>
          <h1>${title}</h1>
          <p>登録商品 ${items.length}件 · 交換は参加者全員の承認で成立します。</p>
        </div>
      </div>
      ${saved ? html`<p class="notice" role="status">「${saved.description ?? saved.tags.join("・")}」${saved.criteria ? "を探索対象に登録しました。登録後の最初の集計からレポートに反映されます。" : "を下書きに保存しました。AIに「この品の交換条件を決めたい」と伝えてください。条件が決まるまで探索は始まりません。"}</p>` : ""}
      ${items.length ? html`<section class="report" aria-live="polite">${reportPanel(report)}</section>` : ""}
      <details class="panel registration" ${error || !items.length ? "open" : ""}>
        <summary>動画・写真から商品を登録</summary>
        ${error ? html`<p role="alert">${error}</p>` : ""}
        <form action="/items/upload" method="post" enctype="multipart/form-data">
          ${photoFields()}
          <div>
            <h2>品物と交換の希望を入力</h2>
            <label
              >品物のタグ（空白区切り、20個まで）<input
                required
                name="tags"
                placeholder="例　本 文庫本 美品"
                maxlength="1300"
            /></label>
            <label
              >説明（任意）<input
                name="description"
                placeholder="例　背表紙に小さな傷あり"
                maxlength="1000"
            /></label>
            <label
              >希望メモ（任意・自分用）<textarea
                name="preference"
                maxlength="500"
                rows="2"
                placeholder="例　なるべく価値の高いものがいい。洗濯機も気になる"
              ></textarea>
            </label>
            <p>
              大まかな希望で大丈夫です。AIと条件を相談するときに使えます。金額の自動査定は行いません。
            </p>
            <label
              >探索に使う希望タグ（任意）<input
                name="wanted"
                maxlength="650"
                placeholder="例　洗濯機 冷蔵庫"
            /></label>
            <p>
              どれか1つのタグと完全一致する品を探します。空欄なら下書きになり、AIと相談してから探索を始められます。
            </p>
            <label
              ><input
                type="checkbox"
                name="publish"
                value="yes"
              />希望タグ設定時に写真・説明・タグをみんなの商品に公開する</label
            >
            <p>希望タグがあれば、検索非公開でも探索が始まり、提案相手には品物が表示されます。</p>
            <button type="submit" class="primary">商品を登録</button>
          </div>
          <p role="status" aria-live="polite"></p>
        </form>
        <script nonce="${nonce}">
          ${raw(inventoryScript)};
        </script>
      </details>
      ${items.length ? html`<div class="grid">${items.map(card)}</div>` : html`<p>登録後はここに15分ごとのマッチングレポートが表示されます。</p>`}`,
  );
}

export function catalogPage(rows: Array<Item>, query: string, offset: number, limit: number) {
  const title = "みんなの商品";
  const url = (n: number) => "/items?" + new URLSearchParams({ q: query, offset: String(n) });
  return layout(
    title,
    html`<div class="heading">
        <div>
          <h1>${title}</h1>
          <p>交換できる商品から、気になるものを探しましょう。</p>
        </div>
        <form class="search" action="/items">
          <svg
            width="19"
            height="19"
            viewBox="0 0 24 24"
            stroke="currentColor"
            stroke-width="2"
            fill="none"
            aria-hidden="true"
          >
            <circle cx="10" cy="10" r="7" />
            <path d="m15 15 6 6" /></svg
          ><input
            aria-label="説明・タグで検索"
            type="search"
            placeholder="説明・タグで検索"
            name="q"
            maxlength="200"
            value="${query}"
          /><button class="primary">検索</button>
        </form>
      </div>
      ${query ? html`<p>「${query}」の検索結果　<a href="/items">検索を解除</a></p>` : ""}
      ${rows.length ? html`<div class="grid">${rows.slice(0, limit).map(card)}</div>` : html`<p>${query ? "該当する商品がありません。" : "表示できる商品がありません。"}</p>`}
      <footer>
        <span
          >${offset ? html`<a href="${url(Math.max(0, offset - limit))}">← 前のページ</a>` : ""}</span
        >${rows.length > limit ? html`<a href="${url(offset + limit)}">次のページ →</a>` : ""}
      </footer>`,
  );
}

const inventoryScript = `
const form = document.currentScript.previousElementSibling;
const input = form.elements.photo;
const button = form.querySelector("[type=submit]");
const statusLine = form.querySelector('[role="status"]');
const panel = document.querySelector(".report");
if (panel) {
  const timer = setInterval(async () => {
    try {
      const response = await fetch("/items/report");
      if (response.status === 401) {
        clearInterval(timer);
        panel.textContent = "ログインの有効期限が切れました。再読み込みしてログインしてください。";
      } else if (response.ok) {
        const content = await response.text();
        if (panel.innerHTML !== content) panel.innerHTML = content;
      }
    } catch {
      // Keep the timestamped report until the next refresh.
    }
  }, 60000);
}
const clip = form.querySelector("#clip");
const editor = form.querySelector("#editor");
const video = editor.querySelector("video");
const preview = form.querySelector("#preview");
clip.onchange = () => {
  URL.revokeObjectURL(video.src);
  editor.hidden = !clip.files.length;
  if (!editor.hidden) video.src = URL.createObjectURL(clip.files[0]);
  else video.removeAttribute("src");
};
video.onerror = () => {
  editor.hidden = true;
  statusLine.textContent = "この動画を再生できません。写真を選んでください。";
};
input.onchange = () => {
  URL.revokeObjectURL(preview.src);
  preview.hidden = !input.files.length;
  if (!preview.hidden) preview.src = URL.createObjectURL(input.files[0]);
  statusLine.textContent = "";
};
function setPhoto(blob) {
  if (!blob) throw new Error();
  const transfer = new DataTransfer();
  transfer.items.add(new File([blob], "photo.jpg", {type: blob.type}));
  input.files = transfer.files;
  input.onchange();
}
editor.querySelector("button").onclick = async () => {
  video.pause();
  try {
    if (video.readyState < 2) throw new Error();
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 1440 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
    setPhoto(await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.85)));
    statusLine.textContent = "この場面を商品写真に設定しました。";
  } catch {
    statusLine.textContent = "切り出せませんでした。再生してから再試行するか、写真を選んでください。";
  }
};
form.addEventListener("submit", async event => {
  const file = input.files[0];
  if (!file || file.size <= 1000000) return;
  event.preventDefault();
  if (button.disabled) return;
  button.disabled = true;
  statusLine.textContent = "写真を縮小しています…";
  try {
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 1440 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    for (const quality of [0.85, 0.65, 0.45]) {
      const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
      if (input.files[0] !== file) {
        statusLine.textContent = "写真が変更されました。もう一度登録してください。";
        return;
      }
      if (blob && blob.size <= 1000000) {
        setPhoto(blob);
        statusLine.textContent = "";
        form.requestSubmit();
        return;
      }
    }
  } catch {
    // The browser may not support decoding or replacing the selected file.
  } finally {
    button.disabled = false;
  }
  statusLine.textContent = "縮小できませんでした。1 MB以下の写真を選択してください。";
});
`;
