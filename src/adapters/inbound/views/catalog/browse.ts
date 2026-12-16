import { html } from "hono/html";
import { layout } from "./layout.ts";
import { card } from "./card.ts";
import type { Item } from "./card.ts";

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
