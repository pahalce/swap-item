import { html } from "hono/html";

export function consentPage(clientId: string, redirectUri: string, handle: string) {
  return html`<html lang="ja">
    <meta charset="utf-8" />
    <title>接続の許可</title>
    <h1>自分の商品一覧の読み取りを許可しますか？</h1>
    <p>クライアント ${clientId}</p>
    <p>戻り先 ${redirectUri}</p>
    <p>
      次に選ぶ Google アカウントで接続します。既存の鍵を使う方は、先に<a href="/items/auth"
        >アカウント連携</a
      >を済ませてください。
    </p>
    <form method="post" action="/items/auth/consent">
      <input type="hidden" name="handle" value="${handle}" /><button
        name="decision"
        value="approve"
      >
        許可して Google に進む</button
      ><button name="decision" value="deny">拒否</button>
    </form>
  </html>`;
}
