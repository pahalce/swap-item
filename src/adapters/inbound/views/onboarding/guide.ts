import { html } from "hono/html";
import { page } from "./layout.ts";
import { connectionSteps, usageGuide } from "./instructions.ts";

export function guidePage(origin: string, nonce: string) {
  return page(
    "swap-itemの使い方",
    html`<h1>swap-itemの使い方</h1>
      <p><a href="/items">みんなの商品</a>　<a href="/items/mine">自分の商品</a></p>
      <p class="lead">
        ChatGPTやMuseに手持ちの品と「何となら交換したいか」を伝えるだけで、AIが他の利用者との交換を探します。2人の直接交換だけでなく、3人以上で品物が一巡する交換も探します。交換するかどうかは、提案を見てあなたが決めます。
      </p>

      <h2>はじめるまでの流れ</h2>
      <ol>
        <li>
          下の「利用を始める」を押して、あなた専用の接続用の鍵を発行する（運営から招待URLを受け取った場合は、そちらからでも同じです）
        </li>
        <li>表示された接続情報を、下の手順でChatGPTかMuse（両方でも可）に登録する</li>
        <li>AIの案内で商品を撮影し、マッチングレポートで進み具合を確認する</li>
      </ol>
      <section class="card">
        <h3>利用を始める</h3>
        <ul>
          <li>
            鍵は<strong>次の画面で一度だけ</strong>表示されます。自分の端末で開き、そのまま設定してください。
          </li>
          <li>
            鍵を持っている人は、あなたとして品物の登録や提案の承認ができます。他人に渡したり、チャットに貼ったりしないでください。
          </li>
          <li>
            押すたびに新しい利用者として登録されます。すでに鍵を持っている場合は押さないでください。
          </li>
        </ul>
        <form method="post" action="/start">
          <button class="primary" type="submit">利用を始める（鍵を発行する）</button>
        </form>
      </section>
      <p class="note">
        このページには鍵は表示されません。設定には、鍵の発行画面で控えた接続情報を使ってください。
      </p>
      ${connectionSteps(origin, {
        chatgpt: placeholder(
          "ChatGPT用の接続URL",
          "鍵の発行画面で表示された「ChatGPT用の接続URL」（鍵を含みます）",
        ),
        muse: placeholder("Bearerトークン（Muse用の鍵）", "鍵の発行画面で表示された「Muse用の鍵」"),
      })}
      ${usageGuide()}`,
    nonce,
  );
}

function placeholder(label: string, text: string) {
  return html`<div class="field">
    <span class="label">${label}</span>
    <p class="placeholder">${text}</p>
  </div>`;
}
