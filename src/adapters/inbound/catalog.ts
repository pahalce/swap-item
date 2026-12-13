import type { MatchingReport } from "../../modules/matching/domain.ts";
import { html, raw } from "hono/html";
import type { InferOutput } from "valibot";
import { videoPath } from "../../edge/video.ts";
import type { inventoryItem } from "../../modules/item/domain.ts";

type Item = Pick<OwnItem, "video" | "title" | "id" | "description" | "tags" | "photo">;
type OwnItem = InferOutput<typeof inventoryItem>;

const styles = `
*{box-sizing:border-box}
body{margin:0;color:#1d342f;background:#f8f9f6;font:15px/1.65 system-ui,"Hiragino Sans",sans-serif}
a{color:#166950;text-underline-offset:4px}
header{background:white;border-bottom:1px solid #dfe6df}
.bar,main{max-width:1200px;margin:auto;padding:0 30px}
.bar,nav,.heading,.brand,.search,.status,footer{display:flex;align-items:center}
.bar{gap:56px;min-height:60px}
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
.media{max-width:620px;margin:32px auto}
.media .tags,.media button{margin-top:14px}
.media button{width:100%;padding:12px}.media button:disabled{opacity:.5;cursor:default}
.media .terms{background:#e9f5ee;border:0;margin:20px 0 0;padding:14px;font-size:14px}.media [hidden]{display:none}body:has(#camera) nav{display:none}body:has(#camera) .bar{padding-block:12px}
.media video,article video{width:100%;max-height:420px;background:#102520}
.media video{margin:14px 0;border-radius:10px}
article video{aspect-ratio:3/2;display:block}
.media [role=status]{margin-top:12px;color:#166950}
.report{background:#e3f2e9;border:1px solid #c7e2d1;border-radius:16px;padding:20px 24px;margin-bottom:20px}
.report-head{display:flex;justify-content:space-between;flex-wrap:wrap;align-items:center}
.report h2{margin:0;color:#10523e}.report p,.report small{color:#365d4c}
dl{display:flex;flex-wrap:wrap;gap:14px;margin:16px 0}
dl div{flex:1;min-width:108px}dt{font-size:13px}dd{margin:0;font-size:26px;font-weight:bold}dd small{font-size:13px}
.terms{background:white;border:1px solid #dce6de;border-radius:14px;padding:18px 22px;margin:0 0 22px;font-weight:600}
.info p{margin-bottom:14px;white-space:pre-line}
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
  const title = path.startsWith("/items/watch/")
    ? "交換相手の動画"
    : path === "/items"
      ? "みんなの商品"
      : "自分の商品";
  return layout(
    title,
    html`<section class="panel">
      <h1>${title}</h1>
      <p>登録時に発行された鍵でログインしてください。動画と商品一覧を30分間閲覧できます。</p>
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
    ${item.video ? html`<video controls playsinline preload="metadata" src="${item.video}" aria-label="${item.title ?? "商品"}の動画"></video>` : item.photo ? html`<div class="photo"><img src="${item.photo}" alt="${item.tags.join("・")}の写真" loading="lazy" referrerpolicy="no-referrer" width="900" height="600" /></div>` : ""}
    <div class="info">
      ${own ? status(own) : ""}
      <h2>${item.title ?? item.description ?? item.tags.join("・")}</h2>
      ${item.title && item.description ? html`<p>${item.description}</p>` : ""}
      ${!item.title && !item.photo ? html`<small>画像未登録</small>` : ""}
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

export function watchPage(id: string) {
  return layout(
    "交換相手の動画",
    html`<section class="panel media">
      <h1>交換相手の動画</h1>
      <video src="${videoPath(id)}" controls playsinline preload="metadata"></video>
      <p>
        傷や動作を確認し、元のチャットで承認または辞退を伝えてください。再生できない場合は<a
          href="${videoPath(id)}"
          download
          >動画を保存</a
        >できます。
      </p>
    </section>`,
  );
}

export function capturePage(nonce: string) {
  return layout(
    "商品の撮影",
    html`<section class="panel media">
        <span class="status live" id="stage">1 / 3　撮影</span>
        <div id="camera">
          <h1 id="heading">商品を撮影</h1>
          <p id="hint">
            全体から型番、傷や汚れ、動く様子へ。10〜20秒を目安にゆっくり映してください。
          </p>
          <video playsinline muted autoplay hidden></video>
          <p id="message" role="status">カメラとマイクの使用を許可してください。</p>
          <button class="primary" id="record" hidden>撮影を開始</button>
          <input id="file" type="file" accept="video/*" capture="environment" hidden />
          <button class="primary" id="native" hidden>端末のカメラで撮る</button>
          <button class="primary" id="send" hidden>この動画で確定</button>
          <button id="retry" hidden>撮り直す</button>
          <div class="terms">
            映像と音声はAIの確認用に仮保存されます。顔・住所・私的な会話が入らないようにしてください。
            <p>登録はチャットで同意した後です。上限80 MB。</p>
          </div>
        </div>
        <div id="done" hidden>
          <h1>撮影できました</h1>
          <p>
            まだ登録されていません。元のチャットに戻り、<strong>「撮影したよ」</strong>と送ってください。AIが動画を確認し、登録案を作ります。
          </p>
          <button id="back" class="primary">チャットに戻る</button>
          <p>戻れない場合はこの画面を閉じてください。</p>
        </div>
      </section>
      <script nonce="${nonce}">
        ${raw(cameraScript)};
      </script>`,
    false,
  );
}

const cameraScript = `
const el=id=>document.getElementById(id);
const video=document.querySelector("video");
const message=text=>el("message").textContent=text;
let stream,clip,timer;
function release(){
 clearInterval(timer);
 stream?.getTracks().forEach(track=>track.stop());
 video.srcObject=null;
 if(video.src)URL.revokeObjectURL(video.src);
 video.removeAttribute("src");
}
window.addEventListener("pagehide",release);
function preview(blob){
 release();
 clip=blob;
 el("stage").textContent="2 / 3　動画の確認";
 el("heading").textContent="映像と音声を確認";
 el("hint").hidden=true;
 el("record").hidden=el("native").hidden=true;
 el("retry").hidden=false;
 video.hidden=video.autoplay=video.muted=false;
 video.controls=true;
 video.src=URL.createObjectURL(blob);
 el("send").hidden=!blob.size||blob.size>80000000;
 message(el("send").hidden?"80 MB以内で撮り直してください。":"傷や汚れは見えますか？ 個人情報が入っていないか確認してください。");
}
function nativeCamera(){
 release();
 video.hidden=el("record").hidden=true;
 el("native").hidden=false;
 message("端末のカメラで動画を撮影してください。");
}
async function openCamera(){
 try{
 const mime=["video/mp4","video/webm"].find(type=>MediaRecorder.isTypeSupported(type));
 if(!mime)return nativeCamera();
 stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"}},audio:true});
 video.srcObject=stream;
 video.hidden=el("record").hidden=false;
 message("撮影は最長30秒です。");
 const recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:5000000});
 const chunks=[];
 recorder.ondataavailable=e=>chunks.push(e.data);
 recorder.onstop=()=>preview(new Blob(chunks,{type:mime}));
 el("record").onclick=()=>{
 if(recorder.state==="recording")return recorder.stop();
 try{recorder.start();}catch{return nativeCamera();}
 el("record").textContent="撮影を終了";
 let seconds=0;
 message("録画中　0 / 30 秒");
 timer=setInterval(()=>{
 message("録画中　"+(++seconds)+" / 30 秒");
 if(seconds>=30 && recorder.state==="recording")recorder.stop();
 },1000);
 };
 }catch{nativeCamera();}
}
el("native").onclick=()=>el("file").click();
el("file").onchange=e=>{if(e.target.files[0])preview(e.target.files[0]);};
el("retry").onclick=()=>location.reload();
function back(){
 if(history.length===1||window.opener)window.close();
 else if(document.referrer)history.back();
}
el("back").onclick=back;
el("send").onclick=async()=>{
 video.pause();
 el("send").disabled=el("retry").disabled=true;
 message("動画を保存中です。このままお待ちください。");
 try{
 const response=await fetch(location.pathname,{method:"POST",body:clip});
 if(!response.ok){
 message(response.status===410?"撮影済みか期限切れです。元のチャットで確認してください。":(await response.json()).error);
 return;
 }
 release();
 el("camera").hidden=true;
 el("stage").textContent="3 / 3　チャットで登録内容を確認";
 el("done").hidden=false;
 setTimeout(back,1800);
 }catch{message("保存できませんでした。通信状態を確認してもう一度お試しください。");}
 finally{el("send").disabled=el("retry").disabled=false;}
};
openCamera();
`;

export function inventoryPage(items: Array<OwnItem>, nonce: string, report: MatchingReport | null) {
  const title = "自分の商品";
  return layout(
    title,
    html`<div class="heading">
        <div>
          <h1>${title}</h1>
          <p>登録商品 ${items.length}件 · 交換は参加者全員の承認で成立します。</p>
        </div>
      </div>
      ${items.length ? html`<section class="report" aria-live="polite">${reportPanel(report)}</section>` : ""}
      <div class="terms">
        新しい品はチャットから登録
        <p>
          ChatGPT・Museに「出品したい」と伝え、届いたリンクで動画を撮影してください。チャットに戻り、AIが作った登録案と交換の希望を確認します。<a
            href="/guide"
            >使い方を見る</a
          >
        </p>
      </div>
      <div class="grid">${items.map(card)}</div>
      <script nonce="${nonce}">
        ${raw(inventoryScript)};
      </script>`,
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
`;
