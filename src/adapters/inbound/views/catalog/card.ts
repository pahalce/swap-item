import { html } from "hono/html";
import type { Item as OwnItem } from "../../../../modules/item/domain.ts";

export type Item = Pick<OwnItem, "video" | "title" | "id" | "description" | "tags" | "photo">;

function status(item: OwnItem) {
  if (item.status === "exchanged") {
    return html`<span class="status">交換済み</span>`;
  }
  if (item.status === "draft") {
    return html`<span class="status pending">条件未設定</span>`;
  }
  return item.status === "listed"
    ? html`<span class="status live">探索対象 · 検索公開中</span>`
    : html`<span class="status">探索対象 · 検索非公開</span>`;
}

export function card(item: Item | OwnItem) {
  const own = "status" in item ? item : null;
  const wanted = own && own.status !== "draft" ? own.criteria : null;
  return html`<article>
    ${item.video ? html`<video controls playsinline preload="metadata" src="${item.video}" aria-label="${item.title ?? "商品"}の動画"></video>` : item.photo ? html`<div class="photo"><img src="${item.photo}" alt="${item.tags.join("・")}の写真" loading="lazy" referrerpolicy="no-referrer" width="900" height="600" /></div>` : ""}
    <div class="info">
      ${own ? status(own) : ""}
      <h2>${item.title ?? item.description ?? item.tags.join("・")}</h2>
      ${item.title && item.description ? html`<p>${item.description}</p>` : ""}
      ${!item.title && !item.photo ? html`<small>画像未登録</small>` : ""}
      <div class="tags">${item.tags.map((tag) => html`<span>${tag}</span>`)}</div>
      ${own ? html`<div class="condition">${own.preference ? html`<small>希望メモ（自分用）</small>${own.preference}` : ""}<small>探索条件</small>${wanted?.map((group) => group.join(" ＋ ")).join(" または ") ?? "未設定 · AIに希望を伝えて探索を始めましょう"}</div>` : ""}
    </div>
  </article>`;
}
