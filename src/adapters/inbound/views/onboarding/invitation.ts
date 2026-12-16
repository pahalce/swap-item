import { html } from "hono/html";
import { page } from "./layout.ts";
import { INVITATION_LIFETIME_MS } from "../../../../modules/onboarding/domain.ts";

const INVITATION_LIFETIME_DAYS = INVITATION_LIFETIME_MS / 86_400_000;

export function welcomePage() {
  return page(
    "swap-itemへの招待",
    html`<h1>swap-itemへようこそ</h1>
      <p class="lead">
        ChatGPTやMuseに手持ちの品と「何となら交換したいか」を伝えるだけで、AIが他の利用者との交換を探します。交換するかどうかは、提案を見てあなたが決めます。
      </p>

      <h2>はじめるまでの流れ</h2>
      <ol>
        <li>この画面で、あなた専用の接続用の鍵を発行する</li>
        <li>ChatGPTかMuse（両方でも可）に、表示された接続情報を登録する</li>
        <li>AIのリンクで撮影し、チャットで希望と登録内容を確認する</li>
        <li>届いた交換の提案を確認し、承認または辞退する</li>
      </ol>

      <section class="card">
        <h3>発行する前に</h3>
        <ul>
          <li>
            鍵は<strong>この後の画面で一度だけ</strong>表示されます。自分の端末で開き、そのまま設定してください。
          </li>
          <li>発行するとこの招待リンクは使えなくなります。</li>
          <li>
            鍵を持っている人は、あなたとして品物の登録や提案の承認ができます。他人に渡したり、チャットに貼ったりしないでください。
          </li>
        </ul>
      </section>

      <p class="note">設定の詳しい手順は <a href="/guide">使い方ガイド</a> で先に確認できます。</p>

      <form method="post">
        <button class="primary" type="submit">接続用の鍵を発行する</button>
      </form>`,
  );
}

export function unavailablePage() {
  return page(
    "招待リンクが無効です",
    html`<h1>この招待リンクは使えません</h1>
      <p>
        リンクの有効期限（発行から${INVITATION_LIFETIME_DAYS}日）が切れているか、すでに鍵の発行に使われています。招待をくれた運営に新しい招待リンクを依頼するか、<a
          href="/guide"
          >使い方ガイド</a
        >から利用を始めてください。
      </p>`,
  );
}
