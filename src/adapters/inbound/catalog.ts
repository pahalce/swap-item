import { staticTags } from "../../../web/static.tsx";
import { buttonStyle } from "../../../web/ui/button.ts";
import { doubleTapMs } from "../../../web/ui/double-tap.ts";
import { panelStyle, titleTop } from "../../../web/ui/frame-style.ts";
import { detailsOf, nameOf } from "../../../web/ui/item.ts";
import { stillFrameSecond, withSafariStillFrame } from "../../../web/ui/still-frame.ts";
import { layout } from "./layout.ts";
import { errorMessages, filming, itemStatus } from "./messages.ts";
import type { MatchingReport } from "../../modules/matching/domain.ts";
import { html, raw } from "hono/html";
import { stillLengthHeader, stillLimit, stillType } from "../../edge/still.ts";
import { videoLimit } from "../../edge/video.ts";
import type { Item as OwnItem } from "../../modules/item/domain.ts";

type Item = Pick<OwnItem, "video" | "title" | "id" | "description" | "tags" | "photo">;

function status(item: OwnItem) {
  const words = itemStatus[item.status];
  return item.status === "listed"
    ? html`<span class="status live">相手を探しています · ${words}</span>`
    : html`<span class="status">${words}</span>`;
}

function media(item: Item, { deferred }: { deferred: boolean }) {
  const loading = deferred ? "lazy" : "eager";
  if (item.video) {
    return html`<video
      controls
      playsinline
      preload="${deferred && item.photo ? "none" : "metadata"}"
      loading="${loading}"
      ${item.photo ? html`poster="${item.photo}"` : ""}
      src="${item.photo ? item.video : withSafariStillFrame(item.video)}"
      aria-label="${nameOf(item)}の動画"
    ></video>`;
  }
  return item.photo
    ? html`<img
        src="${item.photo}"
        alt="${nameOf(item)}の写真"
        loading="${loading}"
        width="900"
        height="600"
      />`
    : "";
}

function about(item: Item) {
  const details = detailsOf(item);
  return html`${details ? html`<p>${details}</p>` : ""} ${raw(staticTags(item.tags))}`;
}

function card(item: Item | OwnItem) {
  const own = "status" in item ? item : null;
  return html`<article>
    ${media(item, { deferred: true })}
    <div class="info">
      ${own ? status(own) : ""}
      <h2>${nameOf(item)}</h2>
      ${about(item)}
      ${own?.preference ? html`<div class="memo"><small>希望メモ（自分用）</small>${own.preference}</div>` : ""}
    </div>
  </article>`;
}

export function reportPanel(report: MatchingReport | null) {
  if (!report) {
    return html`<h2>交換の状況</h2>
      <div aria-live="polite"><p>品を登録すると、交換の状況が表示されます。</p></div>`;
  }
  const time = new Date(report.checkedAt).toLocaleString("ja-JP", {
    timeZone: "Asia/Tokyo",
    dateStyle: "short",
    timeStyle: "short",
  });
  const stats = [
    ["相手を探している品", report.searching],
    ["非公開の品", report.unpublished],
    ["あなたが決める", report.unanswered],
    ["相手の返事待ち", report.waiting],
    ["交換済み", report.exchanged],
  ];
  return html`<div class="report-head">
      <h2>交換の状況</h2>
      <small>${time}（日本時間）時点</small>
    </div>
    <div aria-live="polite">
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
        ${report.unanswered ? html`あなたの返事を待っているマッチがあります。<a href="/items/proposals">マッチを見る</a>` : report.waiting ? "あなたは「交換する」と決めました。相手も決めると成立します。" : report.searching ? "返事を待っているマッチはありません。お互いに「ほしい」と思うとマッチします。" : "いま相手を探している品はありません。"}
      </p>
      ${report.unpublished ? html`<p>非公開の品は、相手を探せません。公開する時は、AIに「登録した品を公開して」と伝えてください。</p>` : ""}
    </div>`;
}

export function itemPage(item: Item, unanswered: number) {
  return layout(
    nameOf(item),
    html`<article class="panel media ${panelStyle}">
      ${media(item, { deferred: false })}
      <h1>${nameOf(item)}</h1>
      ${about(item)}
    </article>`,
    { unanswered },
  );
}

export function itemUnavailablePage(unanswered: number) {
  const title = "この品は見られません";
  return layout(
    title,
    html`<section class="panel ${panelStyle}">
      <h1>${title}</h1>
      <p>${errorMessages.target_unavailable}</p>
    </section>`,
    { unanswered },
  );
}

export function capturePage(nonce: string) {
  return layout(
    "品の撮影",
    html`<section class="panel media ${panelStyle}">
        <div id="camera">
          <h1 id="heading" tabindex="-1" aria-describedby="message">品を撮影</h1>
          <p id="hint">${filming.subject}</p>
          <video playsinline muted autoplay hidden></video>
          <div id="before">
            <p>${filming.length}</p>
            <p>${filming.privacy}</p>
          </div>
          <p id="message" role="status">カメラを許可してください。</p>
          <button class="${buttonStyle("ink")}" id="record" hidden>撮影を開始</button>
          <input id="file" type="file" accept="video/*" capture="environment" hidden />
          <button class="${buttonStyle("ink")}" id="native" hidden>端末のカメラで撮る</button>
          <button class="${buttonStyle("ink")}" id="send" hidden>送る</button>
          <button class="${buttonStyle("quiet")}" id="retry" hidden>撮り直す</button>
        </div>
        <div id="done" hidden>
          <h1 id="done-heading" tabindex="-1">撮影できました</h1>
          <p>チャットに戻って<strong>「撮影したよ」</strong>と送ってください。</p>
          <button id="back" class="${buttonStyle("ink")}" hidden>チャットに戻る</button>
        </div>
      </section>
      <script nonce="${nonce}">
        ${raw(cameraScript)};
      </script>`,
    null,
  );
}

const cameraScript = `
const el=id=>document.getElementById(id);
const video=document.querySelector("video");
const message=(text,live="polite")=>{
 el("message").ariaLive=live;
 el("message").textContent=text;
};
let stream,clip,still,timer;
let stoppedAt=-Infinity;
const secondTapOfStop=event=>event.timeStamp-stoppedAt<${doubleTapMs};
function release(){
 clearInterval(timer);
 stream?.getTracks().forEach(track=>track.stop());
 video.srcObject=null;
 if(video.src)URL.revokeObjectURL(video.src);
 video.removeAttribute("src");
}
window.addEventListener("pagehide",release);
const stillLongEdge=960;
const stillTimeoutMs=3000;
const autoLeaveMs=1800;
const leavingLimitMs=30000;
function stillOfPreview(){
 return new Promise(resolve=>{
 let nextTry;
 const finish=image=>{
 clearTimeout(limit);
 cancelAnimationFrame(nextTry);
 video.onerror=video.onloadedmetadata=video.onseeked=null;
 resolve(image);
 };
 const limit=setTimeout(finish,stillTimeoutMs,null);
 const drawOncePainted=()=>{
 cancelAnimationFrame(nextTry);
 const scale=Math.min(1,stillLongEdge/Math.max(video.videoWidth,video.videoHeight));
 const canvas=document.createElement("canvas");
 canvas.width=Math.round(video.videoWidth*scale);
 canvas.height=Math.round(video.videoHeight*scale);
 const context=canvas.getContext("2d");
 context.drawImage(video,0,0,canvas.width,canvas.height);
 const [,,,opacity]=context.getImageData(canvas.width>>1,canvas.height>>1,1,1).data;
 if(!opacity){
 nextTry=requestAnimationFrame(drawOncePainted);
 return;
 }
 canvas.toBlob(image=>finish(image?.type==="${stillType}"&&image.size<=${stillLimit}?image:null),"${stillType}",.8);
 };
 video.onerror=()=>finish(null);
 video.onloadedmetadata=()=>{video.currentTime=${stillFrameSecond};};
 video.onseeked=drawOncePainted;
 });
}
function preview(blob){
 release();
 clip=blob;
 still=stillOfPreview();
 el("heading").textContent="この動画で送りますか？";
 el("hint").hidden=el("before").hidden=true;
 el("record").hidden=el("native").hidden=true;
 el("retry").hidden=false;
 video.hidden=video.autoplay=video.muted=false;
 video.controls=true;
 video.src=URL.createObjectURL(blob);
 el("send").hidden=!blob.size||blob.size>${videoLimit};
 message(!blob.size?"動画を記録できませんでした。もう一度撮り直してください。":el("send").hidden?"動画が長すぎます。短く撮り直してください。":"");
 el("heading").focus({preventScroll:true});
}
function nativeCamera(){
 release();
 video.hidden=el("record").hidden=true;
 el("native").hidden=false;
 message("");
}
async function openCamera(){
 try{
 const mime=["video/mp4","video/webm"].find(type=>MediaRecorder.isTypeSupported(type));
 if(!mime)return nativeCamera();
 stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"}},audio:true});
 video.srcObject=stream;
 video.hidden=el("record").hidden=false;
 message("");
 const recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:5000000});
 const chunks=[];
 recorder.ondataavailable=e=>chunks.push(e.data);
 recorder.onstop=()=>{
 stoppedAt=performance.now();
 preview(new Blob(chunks,{type:mime}));
 };
 const stop=()=>{
 el("record").disabled=true;
 recorder.stop();
 };
 el("record").onclick=()=>{
 if(recorder.state==="recording")return stop();
 try{recorder.start();}catch{
 nativeCamera();
 el("native").focus({preventScroll:true});
 return;
 }
 el("before").hidden=true;
 el("record").textContent="停止";
 let seconds=0;
 message("0 / 30 秒");
 timer=setInterval(()=>{
 message((++seconds)+" / 30 秒","off");
 if(seconds>=30 && recorder.state==="recording")stop();
 },1000);
 };
 }catch{nativeCamera();}
}
el("native").onclick=()=>el("file").click();
el("file").onchange=e=>{if(e.target.files[0])preview(e.target.files[0]);};
el("retry").onclick=event=>{if(!secondTapOfStop(event))location.reload();};
function wayBackToChat(){
 if(history.length===1||window.opener)return ()=>window.close();
 if(document.referrer)return ()=>history.back();
 return null;
}
function offerWayBackToChat(){
 const goBack=wayBackToChat();
 if(!goBack)return;
 let nextStep;
 const stay=()=>{
 clearTimeout(nextStep);
 el("back").ariaDisabled="false";
 };
 const leave=()=>{
 if(el("back").ariaDisabled==="true")return;
 clearTimeout(nextStep);
 el("back").ariaDisabled="true";
 nextStep=setTimeout(stay,leavingLimitMs);
 goBack();
 };
 el("back").hidden=false;
 el("back").onclick=leave;
 window.addEventListener("pageshow",event=>{if(event.persisted)stay();});
 nextStep=setTimeout(leave,autoLeaveMs);
}
el("send").onclick=async event=>{
 if(el("send").ariaDisabled==="true"||secondTapOfStop(event))return;
 video.pause();
 el("send").ariaDisabled="true";
 el("retry").disabled=true;
 message("送信中…");
 try{
 const image=await still;
 const response=await fetch(location.pathname,{
 method:"POST",
 headers:image?{"${stillLengthHeader}":image.size}:{},
 body:image?new Blob([image,clip],{type:clip.type}):clip,
 });
 if(!response.ok){
 const body=await response.json().catch(()=>null);
 message(body?.error??(response.status===410?"このリンクは使えません。チャットでもう一度リンクをもらってください。":"送れませんでした。もう一度お試しください。"));
 return;
 }
 release();
 el("camera").hidden=true;
 el("done").hidden=false;
 el("done-heading").focus({preventScroll:true});
 offerWayBackToChat();
 }catch{message("送れませんでした。もう一度お試しください。");}
 finally{
 el("send").ariaDisabled="false";
 el("retry").disabled=false;
 }
};
openCamera();
`;

export function inventoryPage(
  items: Array<OwnItem>,
  nonce: string,
  report: MatchingReport | null,
  unanswered: number,
) {
  const title = "自分の品";
  return layout(
    title,
    html`<div class="heading ${titleTop}">
        <div>
          <h1>${title}</h1>
          <p>登録した品 ${items.length}件 · 交換は、2人とも「交換する」と決めると成立します。</p>
        </div>
      </div>
      ${items.length ? html`<section class="report">${reportPanel(report)}</section>` : ""}
      <div class="terms">
        新しい品はチャットから登録
        <p>
          ChatGPT・Museに「出品したい」と伝え、届いたリンクで動画を撮影してください。チャットに戻り、AIが作った登録案と公開範囲を確認します。<a
            href="/guide"
            >使い方を見る</a
          >
        </p>
      </div>
      <div class="cards">${items.map(card)}</div>
      <script nonce="${nonce}">
        ${raw(inventoryScript)};
      </script>`,
    { unanswered },
    "mine",
  );
}

export function catalogPage(
  rows: Array<Item>,
  { query, offset, limit }: { query: string; offset: number; limit: number },
  unanswered: number,
) {
  const title = "みんなの品";
  const url = (n: number) => "/items?" + new URLSearchParams({ q: query, offset: String(n) });
  return layout(
    title,
    html`<div class="heading ${titleTop}">
        <div>
          <h1>${title}</h1>
          <p>交換できる品から、気になるものを探しましょう。</p>
        </div>
        <form class="search" action="/items">
          <svg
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
          /><button class="${buttonStyle("ink", "small")}">検索</button>
        </form>
      </div>
      ${query ? html`<p>「${query}」の検索結果　<a href="/items">検索を解除</a></p>` : ""}
      ${rows.length ? html`<div class="cards">${rows.slice(0, limit).map(card)}</div>` : html`<p>${query ? "合う品が見つかりませんでした。" : "いま見られる品はありません。"}</p>`}
      <footer class="pager">
        <span
          >${offset ? html`<a href="${url(Math.max(0, offset - limit))}">← 前のページ</a>` : ""}</span
        >${rows.length > limit ? html`<a href="${url(offset + limit)}">次のページ →</a>` : ""}
      </footer>`,
    { unanswered },
    "search",
  );
}

const inventoryScript = `
const panel = document.querySelector(".report");
if (panel) {
  const refresh = async () => {
    if (document.visibilityState !== "visible") return;
    try {
      const response = await fetch("/items/report");
      if (response.status === 401) {
        clearInterval(timer);
        document.removeEventListener("visibilitychange", refresh);
        panel.querySelector("[aria-live]").textContent = "ログインの有効期限が切れました。再読み込みしてログインしてください。";
      } else if (response.ok) {
        const latest = new DOMParser().parseFromString(await response.text(), "text/html");
        for (const part of [".report-head small", "[aria-live]"]) {
          const shown = panel.querySelector(part);
          const next = latest.querySelector(part);
          if (shown && next && shown.innerHTML !== next.innerHTML) shown.replaceChildren(...next.childNodes);
        }
      }
    } catch {
      return;
    }
  };
  const timer = setInterval(refresh, 60000);
  document.addEventListener("visibilitychange", refresh);
}
`;
