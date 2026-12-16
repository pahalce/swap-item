import { html } from "hono/html";
import type { MatchingReport } from "../../../../modules/matching/domain.ts";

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
