import { html } from "hono/html";

export function accountPage(linkExisting: boolean, connections: Array<{ client: string }>) {
  return html`<html lang="ja">
    <meta charset="utf-8" />
    <title>アカウント接続</title>
    <h1>アカウント接続</h1>
    <p>
      既存の出品を引き継ぐには、先に<a href="/items">従来の鍵でログイン</a>してから Google
      アカウントを連携してください。初回の Google ログインでは新しい利用者 ID が作成されます。
    </p>
    <form method="post" action="/items/auth/login">
      <button>
        ${linkExisting ? "この利用者に Google アカウントを連携" : "Google でログイン"}
      </button>
    </form>
    <a href="/items/mine">自分の商品</a
    >${connections.map((row) => html`<form method="post" action="/items/auth/disconnect"><button name="client" value="${row.client}">${row.client} の接続を解除</button></form>`)}
  </html>`;
}
