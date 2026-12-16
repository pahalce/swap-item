import { html } from "hono/html";
import { page } from "./layout.ts";
import { copyField, connectionSteps, usageGuide } from "./instructions.ts";

export function keysPage(
  origin: string,
  keys: { owner: string; chatgpt: string; muse: string },
  nonce: string,
) {
  return page(
    "swap-itemの接続設定",
    html`<h1>接続用の鍵を発行しました</h1>
      <p class="warn">
        <strong>この画面を閉じると鍵は二度と表示されません。</strong
        >先に下の手順で設定を済ませてください。2つの鍵はどちらもあなたの品物と提案につながります。
      </p>
      ${connectionSteps(origin, {
        chatgpt: copyField(
          "chatgpt",
          "ChatGPT用の接続URL（鍵を含みます）",
          `${origin}/mcp/${keys.chatgpt}`,
        ),
        muse: copyField("muse-key", "Bearerトークン（Muse用の鍵）", keys.muse),
      })}
      <p><a href="/items">みんなの商品</a>　<a href="/items/mine">自分の商品</a></p>
      ${usageGuide()}
      <p class="note">
        あなたの利用者ID: <code>${keys.owner}</code><br />
        運営に問い合わせるときに伝えてください。鍵ではないので、知られても操作はされません。
      </p>
      <p class="note">
        この手順は鍵を除いて <a href="/guide">使い方ガイド</a> でいつでも読み返せます。
      </p>`,
    nonce,
  );
}
