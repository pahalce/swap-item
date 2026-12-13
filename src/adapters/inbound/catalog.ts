import { html, raw } from "hono/html";
import type { InferOutput } from "valibot";
import type { resultItem } from "../../modules/discovery/domain.ts";
import type { inventoryItem } from "../../modules/item/domain.ts";

type Item = InferOutput<typeof resultItem>;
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
article,.panel{border-radius:17px;border:1px solid #dee5de;background:white;overflow:hidden;overflow-wrap:anywhere;box-shadow:0 2px 4px #1f452608}
.art{height:148px;display:grid;place-items:center}
.art svg{height:112px;width:140px;transform:rotate(-7deg)}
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
@media(max-width:560px){.grid{grid-template-columns:1fr;gap:16px}.art{height:128px}}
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

// Illustrate common tags locally. Never load another member's photo URL.
const pictures: Array<[RegExp, string, string]> = [
  [
    /カメラ/,
    "#f6e7cd",
    '<rect x="19" y="32" width="82" height="52" rx="8"/><path d="M20 48h80v24H20zM43 32l6-11h23l6 11H43ZM28 32v-6h10v6" fill="#c89554"/><circle cx="61" cy="58" r="21"/><circle cx="61" cy="58" r="14" fill="#435b57"/><path d="M54 56q1-5 6-6" stroke="white"/><path d="M85 40h7"/>',
  ],
  [
    /双眼鏡/,
    "#e0ecdc",
    '<path d="M28 55l10-32h14l3 32m10 0 4-32h14l10 32M45 46h32v16H45z"/><path d="M15 65l12-29h25l5 29m6 0 5-29h25l12 29" fill="#83aa88"/><circle cx="36" cy="66" r="21"/><circle cx="84" cy="66" r="21"/><g fill="#48685f"><circle cx="36" cy="66" r="13"/><circle cx="84" cy="66" r="13"/></g><path d="M30 64l4-4m44 4 4-4" stroke="white"/>',
  ],
  [
    /ケトル|やかん/,
    "#dcebf2",
    '<path d="M38 52Q26 10 64 10t26 48" fill="none"/><path d="M38 60 16 43l-7 4 24 30q0 9 31 9t32-10L85 44H42z" fill="#91bacb"/><path d="M40 45q0-12 24-12t24 12zM58 33v-6h12v6M47 56l-4 15"/>',
  ],
  [
    /ギター/,
    "#f6dfd7",
    '<g transform="rotate(43 60 50)"><path d="M55 45V5h10v40z" fill="#976446"/><path d="M53 13V0h14v13zM48 6h24"/><path d="M60 37C37 31 48 54 39 60C14 92 57 99 60 96C86 100 99 78 81 60C72 54 83 31 60 37Z" fill="#e7a365"/><circle cx="60" cy="58" r="10" fill="#664331"/><path d="M50 80h20"/></g>',
  ],
  [
    /バーナー|コンロ/,
    "#efe4d5",
    '<rect x="29" y="60" width="62" height="28" rx="11" fill="#e7ad57"/><path d="M50 60V48h20v12M33 48h54l8-12M33 48l-8-12M43 76h12"/><path d="M60 42Q39 37 60 10q0 9 9 15 11 13-9 17Z" fill="#ed9561"/>',
  ],
  [
    /^本$|絵本|書籍|小説|写真集/,
    "#e8e3f5",
    '<path d="M23 28 78 15l20 51-56 19Q28 87 23 76Z" fill="#a79bcf"/><path d="M98 66 43 82q-12-2-5-12l56-16z"/><path d="M23 28 78 12l17 43-57 16q-12 1-13 7Z" fill="#c4b7e6"/><path d="m43 35 26-8m-22 18 16-5"/>',
  ],
  [
    /バッグ|かばん|鞄/,
    "#e1eee7",
    '<path d="M43 44V27a17 17 0 0 1 34 0v17" fill="none"/><path d="M28 34h64l5 50q-1 6-8 6H31q-7 0-8-6Z" fill="#b2d4bc"/><path d="M43 35v10m34-10v10M24 77h72"/><path d="M48 52h24v10q-12 14-24 0Z"/>',
  ],
  [
    /ゲーム/,
    "#dcebf2",
    '<path d="M60 36Q23 14 14 68q-2 30 26 2h40q28 28 26-2Q97 14 60 36Z"/><path d="M30 51h18m-9-9v18"/><circle cx="78" cy="54" r="5" fill="#eba07b"/><circle cx="91" cy="46" r="5" fill="#90aecf"/>',
  ],
];
function illustration(tags: Array<string>) {
  const match = pictures.find(([pattern]) => tags.some((tag) => pattern.test(tag)));
  const color = match?.[1] ?? "#e1eee7";
  const shapes =
    match?.[2] ??
    '<path d="m60 12 39 18v41L60 90 21 71V30Z" fill="#add1ba"/><path d="m21 30 39 19 39-19-39-18Z"/><path d="M60 49v41M40 21l39 19v18" fill="none"/>';
  return html`<div class="art" style="background:${color}" aria-hidden="true">
    <svg
      viewBox="0 0 120 104"
      stroke="#31443f"
      stroke-width="3"
      stroke-linejoin="round"
      stroke-linecap="round"
      fill="#fffdf5"
    >
      ${raw(shapes)}
    </svg>
  </div>`;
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
    ${illustration(item.tags)}
    <div class="info">
      ${own ? status(own) : ""}
      <h2>${item.description ?? item.tags.join("・")}</h2>
      <div class="tags">${item.tags.map((tag) => html`<span>${tag}</span>`)}</div>
      ${own ? html`<div class="condition"><small>交換したいもの</small>${own.criteria?.map((group) => group.join(" ＋ ")).join(" または ") ?? "未設定"}</div>` : ""}
    </div>
  </article>`;
}

export function inventoryPage(items: Array<OwnItem>) {
  const title = "自分の商品";
  return layout(
    title,
    html`<div class="heading">
        <div>
          <h1>${title}</h1>
          <p>登録商品 ${items.length}件の公開状態と交換条件です。</p>
        </div>
      </div>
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
