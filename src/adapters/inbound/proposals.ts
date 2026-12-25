import { html, raw } from "hono/html";
import type { Offer } from "../../modules/exchange/domain.ts";
import { layout } from "./catalog.ts";
import { offerReason } from "./messages.ts";
import { turntableStyles } from "./turntable-styles.ts";

const script = import.meta.env.DEV ? "/client/proposals.ts" : "/assets/proposals.js";
const sparks = Array.from({ length: 36 }, (_, i) => i);

type Side = Offer["give"] | Offer["receive"];
const hues = [150, 90, 28, 310, 240];
const nameOf = (item: Side) => item.title ?? item.description ?? "名前のない品";

// Seat 0 is the person looking. Items move one seat down, so the item they give
// goes to the last seat and the one they receive comes from seat 1.
function seatName(seat: number, size: number) {
  return seat === 0 ? "あなた" : size === 2 ? "相手" : `${String.fromCodePoint(64 + seat)}さん`;
}

// An offer only names what the person gives and receives. The rest of the circle
// may be unlisted, so it stays wrapped.
function parcel(seat: number) {
  return html`<svg
    class="parcel"
    viewBox="0 0 120 110"
    aria-hidden="true"
    style="--hue:${hues[seat % hues.length]}"
  >
    <path class="cloth" d="M12 78C10 50 34 40 60 40s50 10 48 38c-1 20-20 26-48 26s-47-6-48-26Z" />
    <path
      class="fold"
      d="M60 42C44 58 34 78 30 101M60 42c16 16 26 36 30 59M60 42c-3 20-3 40 0 62"
    />
    <path class="ear" d="M60 42C46 38 28 26 26 10c18 0 32 12 34 32Z" />
    <path class="ear" d="M60 42c14-4 32-16 34-32-18 0-32 12-34 32Z" />
    <ellipse class="knot" cx="60" cy="42" rx="11" ry="9" />
  </svg>`;
}

function picture(item: Side, arrives: boolean) {
  if (item.photo) {
    return html`<img src="${item.photo}" alt="" draggable="false" referrerpolicy="no-referrer" />`;
  }
  return item.video
    ? html`<video
        src="${item.video}"
        muted
        loop
        playsinline
        preload="metadata"
        ${arrives ? "data-arrives" : ""}
      ></video>`
    : html`<span class="blank">${nameOf(item)}</span>`;
}

// The rim is one arc per hand-over. Arc 0 is the person's own, from them to the last seat.
function rim(size: number) {
  const point = (seat: number, trim: number) => {
    const angle = ((seat * 360) / size + trim) * (Math.PI / 180);
    return `${(100 + 94 * Math.sin(angle)).toFixed(2)} ${(100 + 94 * Math.cos(angle)).toFixed(2)}`;
  };
  return html`<svg class="rim" viewBox="0 0 200 200" aria-hidden="true">
    ${Array.from({ length: size }, (_, i) => {
      const d = `M${point(-i, 0)}A94 94 0 0 1 ${point(-i - 1, 0.01)}`;
      return html`<path class="track" d="${d}" pathLength="1" /><path
          class="${i ? "link" : "link mine"}"
          style="--i:${i}"
          d="${d}"
          pathLength="1"
        />`;
    })}
  </svg>`;
}

function turntable(offer: Offer) {
  const { id, size, give, receive } = offer;
  const phase =
    offer.status === "accepted" ? "accepted" : offer.decision === null ? "open" : "waiting";
  const gives = nameOf(give);
  const receives = nameOf(receive);
  const seats = Array.from({ length: size }, (_, i) => i);
  return html`<swap-turntable
    data-proposal="${id}"
    data-phase="${phase}"
    phase="${phase}"
    seats="${size}"
    rest-text="${gives}はあなたの手元にあります"
    arrived-text="${gives}を渡し、${receives}が手元に届いた状態です"
    aria-label="${gives}と${receives}の交換"
    style="--step:${360 / size}deg;--turn:${phase === "open" ? 0 : 1}"
  >
    <div class="story">
      <p class="eyebrow">${size === 2 ? "ふたりの交換" : `${size}人でつなぐ交換`}</p>
      <div data-when="open sending" data-side="give">
        <h2>「${gives}」を、${size === 2 ? "相手" : "となり"}へ。</h2>
        <p>テーブルを左に回すと、全員の品がひとつ先の席へ動きます。</p>
      </div>
      <div data-when="open sending" data-side="receive">
        <h2>「${receives}」が、あなたの手元へ。</h2>
        <p>${offerReason(offer)}</p>
      </div>
      <div data-when="waiting">
        <h2>あなたの分が、<br />つながりました。</h2>
        <p>残りの人の承認を待っています。全員がつながると交換成立です。</p>
      </div>
      <div data-when="accepted">
        <h2>輪が、<br />つながりました。</h2>
        <p>全員が承認し、「${gives}」と「${receives}」の交換が成立しました。</p>
      </div>
      <div data-when="declined">
        <h2>この輪は、<br />見送りました。</h2>
        <p>「${gives}」はあなたの手元に残ります。次の探索でまた相手を探します。</p>
      </div>
    </div>
    <swap-turntable-stage aria-label="交換のテーブル">
      <div class="world">
        <div class="table"><div class="grain"></div></div>
        ${rim(size)}
        ${seats.map(
          (seat) =>
            html`<div class="${seat ? "seat" : "seat you"}" style="--k:${seat}">
              <span>${seatName(seat, size)}</span>
            </div>`,
        )}
        ${seats.map((seat) => {
          const known = seat === 0 ? give : seat === 1 ? receive : null;
          return html`<div class="shadow" style="--k:${seat}"></div>
            <div
              class="item ${seat === 1 ? "arrives" : known ? "" : "wrapped"}"
              style="--k:${seat}"
            >
              ${known ? html`<div class="photo-card">${picture(known, seat === 1)}</div>` : parcel(seat)}
            </div>`;
        })}
        <div class="sparks" aria-hidden="true">
          ${sparks.map((i) => html`<i style="--i:${i}"></i>`)}
        </div>
      </div>
    </swap-turntable-stage>
    <div class="answer">
      <swap-turntable-approve
        ><button type="button" class="approve">
          <span class="fill"></span><span class="label" data-side="give">回して、届く品を見る</span
          ><span class="label" data-side="receive">長押しで承認</span>
        </button></swap-turntable-approve
      >
      <div class="more">
        ${receive.video ? html`<a href="/items/watch/${receive.id}">届く品の動画を見る</a>` : ""}
        <swap-turntable-decline
          ><button type="button" class="decline">
            <span class="fill"></span><span class="label">長押しで見送る</span>
          </button></swap-turntable-decline
        >
      </div>
      <swap-turntable-message></swap-turntable-message>
    </div>
  </swap-turntable>`;
}

const closed = { declined: "見送り", cancelled: "無効" } as const;

// Those that need an answer come first. The list is already newest first.
const rank = (offer: Offer) => (offer.status === "accepted" ? 2 : offer.decision === null ? 0 : 1);

export function proposalsPage(offers: ReadonlyArray<Offer>, nonce: string) {
  const title = "交換の提案";
  const shown = offers
    .filter((offer) => offer.status === "pending" || offer.status === "accepted")
    .sort((a, b) => rank(a) - rank(b));
  const past = offers.flatMap((offer) =>
    offer.status === "declined" || offer.status === "cancelled"
      ? { offer, label: closed[offer.status] }
      : [],
  );
  return layout(
    title,
    html`<style>
        ${raw(turntableStyles)}
      </style>
      <div class="heading">
        <div>
          <h1>${title}</h1>
          <p>参加者全員が承認すると成立します。回答は取り消せません。</p>
        </div>
      </div>
      ${shown.map(turntable)}
      ${
        shown.length
          ? ""
          : html`<div class="terms">
              回答待ちの提案はありません
              <p>15分ごとに、条件がつながる相手を探しています。</p>
            </div>`
      }
      ${
        past.length
          ? html`<details class="panel past">
              <summary>終了した提案 ${past.length}件</summary>
              <ul>
                ${past.map(
                  ({ offer, label }) =>
                    html`<li>${nameOf(offer.give)} → ${nameOf(offer.receive)}（${label}）</li>`,
                )}
              </ul>
            </details>`
          : ""
      }
      <script type="module" nonce="${nonce}" src="${script}"></script>`,
  );
}
