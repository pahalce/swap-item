import { html } from "hono/html";
import { layout } from "./layout.ts";

export function loginPage(path: string, invalid = false, google = false) {
  const title = path.startsWith("/items/watch/")
    ? "交換相手の動画"
    : path === "/items"
      ? "みんなの商品"
      : "自分の商品";
  return layout(
    title,
    html`<section class="panel">
      <h1>${title}</h1>
      ${google ? html`<p><a href="/items/auth">Google でログイン・接続の管理</a></p>` : ""}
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
