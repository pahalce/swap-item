import { html, raw } from "hono/html";
import { layout } from "./layout.ts";
import type { Item as OwnItem } from "../../../../modules/item/domain.ts";
import type { MatchingReport } from "../../../../modules/matching/domain.ts";
import { reportPanel } from "./report.ts";
import { card } from "./card.ts";

export function inventoryPage(
  items: Array<OwnItem>,
  nonce: string,
  report: MatchingReport | null,
  authEnabled = false,
) {
  const title = "自分の商品";
  return layout(
    title,
    html`<div class="heading">
        <div>
          <h1>${title}</h1>
          ${authEnabled ? html`<a href="/items/auth">Google アカウントと接続の管理</a>` : ""}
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
