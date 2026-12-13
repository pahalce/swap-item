import { html, raw } from "hono/html";
import type { InferOutput } from "valibot";
import type { inventoryItem } from "../../modules/item/domain.ts";

type Item = Pick<OwnItem, "id" | "description" | "tags" | "photo">;
type OwnItem = InferOutput<typeof inventoryItem>;

const styles = `
*{box-sizing:border-box}
body{margin:0;color:#1d342f;background:#f8f9f6;font:15px/1.65 system-ui,"Hiragino Sans",sans-serif}
a{color:#166950;text-underline-offset:4px}
header{background:white;border-bottom:1px solid #dfe6df}
.bar,main{max-width:1200px;margin:auto;padding:0 30px}
.bar,nav,.heading,.brand,.search,.status,footer{display:flex;align-items:center}
.bar{gap:56px}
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
.condition small{display:block;color:#61776e;margin-bottom:4px}
.panel{padding:32px;max-width:520px;margin:64px auto}
.panel input{display:block;width:100%;border:1px solid #bbcabe;padding:12px;border-radius:8px;margin:10px 0 20px}
.panel form{margin-top:24px}
[role=alert]{color:#a32716}
@media(max-width:960px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}.bar{gap:28px}.heading{flex-wrap:wrap}}
@media(max-width:730px){.bar,main{padding-inline:18px}.bar{flex-wrap:wrap;gap:0;padding-top:12px}.brand{font-size:20px}nav{order:3;width:100%;gap:24px}nav a{padding:15px 0 10px;font-size:14px}.end{gap:12px}.end button{padding-left:12px}.heading{margin:26px 0 20px}h1{font-size:25px}.search{width:100%}.search input{flex:1;font-size:16px}.panel{padding:22px;margin:28px auto}}
@media(max-width:560px){.grid{grid-template-columns:1fr;gap:16px}}
`;

function layout(title: string, body: unknown, loggedIn = true) {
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
            <nav>${link("/items", "みんなの商品")}${link("/items/mine", "自分の商品")}</nav>
            <div class="end">
              <a href="/guide">使い方</a
              >${loggedIn ? html`<form method="post" action="/items/logout"><button>ログアウト</button></form>` : ""}
            </div>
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
    ? html`<span class="status live">検索公開中</span>`
    : html`<span class="status">検索非公開</span>`;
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
      ${own ? html`<div class="condition"><small>交換したいもの</small>${own.criteria?.map((group) => group.join(" ＋ ")).join(" または ") ?? "未設定"}</div>` : ""}
    </div>
  </article>`;
}

export function inventoryPage(items: Array<OwnItem>, nonce: string, error = "") {
  const title = "自分の商品";
  return layout(
    title,
    html`<div class="heading">
        <div>
          <h1>${title}</h1>
          <p>登録商品 ${items.length}件の公開状態と交換条件です。</p>
        </div>
      </div>
      <details class="panel" ${error || !items.length ? "open" : ""}>
        <summary>写真から商品を登録</summary>
        ${error ? html`<p role="alert">${error}</p>` : ""}
        <form action="/items/upload" method="post" enctype="multipart/form-data">
          <label
            >商品写真（JPEG・PNG・WebP）<input
              required
              type="file"
              name="photo"
              accept="image/jpeg,image/png,image/webp"
          /></label>
          <label
            >タグ（空白区切り、20個まで）<input
              required
              name="tags"
              placeholder="例　本 文庫本 美品"
              maxlength="1300"
          /></label>
          <label>説明（任意）<input name="description" maxlength="1000" /></label>
          <p>
            1
            MBを超える写真は送信前に縮小します。位置情報などを削除してから登録してください。交換条件は登録後にAIで設定できます。
          </p>
          <button class="primary">商品を登録</button>
          <p role="status"></p>
        </form>
        <script nonce="${nonce}">
          ${raw(resizePhoto)};
        </script>
      </details>
      ${items.length ? html`<div class="grid">${items.map(card)}</div>` : html`<p>まだ商品がありません。<a href="/guide">使い方ガイド</a>を参考に、AIに商品の登録を依頼してください。</p>`}`,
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

const resizePhoto = `
const form = document.currentScript.previousElementSibling;
const input = form.elements.photo;
const button = form.querySelector("button");
const statusLine = form.querySelector('[role="status"]');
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
        const transfer = new DataTransfer();
        transfer.items.add(new File([blob], "photo.jpg", {type: blob.type}));
        input.files = transfer.files;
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
