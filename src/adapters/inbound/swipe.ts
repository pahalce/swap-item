import { html, raw } from "hono/html";
import type { describeCards } from "../../modules/discovery/domain.ts";
import { canOffer } from "../../modules/item/domain.ts";
import type { Item } from "../../modules/item/domain.ts";

type Card = ReturnType<typeof describeCards>[number];
type Deck = {
  cards: ReadonlyArray<Card>;
  hasMore: boolean;
  hasPassed: boolean;
  likes: ReadonlyArray<Card & { proposalId: string | null; ended: boolean }>;
};

// The client bundle is built from web/swipe with a fixed name (vite.config.ts). The dev
// server serves the source and injects its CSS.
const assets = import.meta.env.DEV
  ? html`<script type="module" src="/@vite/client"></script>
      <script type="module" src="/web/swipe/main.tsx"></script>`
  : html`<link rel="stylesheet" href="/app/swipe.css" />
      <script type="module" src="/app/swipe.js"></script>`;

export function describeInventory(items: ReadonlyArray<Item>, selected: string | undefined) {
  const offers = items.flatMap((item) => {
    const { id, title, description, tags, photo, video } = item;
    return canOffer(item) ? [{ id, title, description, tags, photo, video }] : [];
  });
  const drafts = items.filter((item) => item.status === "draft").length;
  return { offers, drafts, offer: offers.find(({ id }) => id === selected) ?? offers[0] ?? null };
}

// The first deck travels with the page, so the first card needs no second request.
export function swipePage(
  { offers, drafts, offer }: ReturnType<typeof describeInventory>,
  deck: Deck | null,
  unanswered: number,
) {
  const data = JSON.stringify({ offers, drafts, unanswered, offerId: offer?.id ?? null, deck });
  return html`<!doctype html>
    <html lang="ja">
      <head>
        <meta charset="utf-8" />
        <meta
          name="viewport"
          content="width=device-width,initial-scale=1,viewport-fit=cover,interactive-widget=resizes-content"
        />
        <meta name="theme-color" content="#eceef2" />
        <title>スワイプで探す | swap-item</title>
        ${assets}
      </head>
      <body>
        <div id="app"></div>
        <noscript>スワイプにはJavaScriptが必要です。<a href="/items">一覧で見る</a></noscript>
        <script type="application/json" id="swipe-data">
          ${raw(data.replaceAll("<", String.raw`\u003c`))}
        </script>
      </body>
    </html>`;
}
