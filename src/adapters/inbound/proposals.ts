import { html } from "hono/html";
import type { decision, Offer } from "../../modules/exchange/domain.ts";
import type { InferOutput } from "valibot";
import { layout } from "./layout.ts";
import { matchedBecause } from "./messages.ts";

type Side = Offer["give"];
const nameOf = (item: Side) => item.title ?? item.description ?? "名前のない品";

const states = {
  unanswered: "あなたの返事待ち",
  waiting: "ほかの人の返事待ち",
  accepted: "交換成立",
  closed: "終了",
} as const;
type State = keyof typeof states;

function stateOf({ status, decision }: Offer): State {
  if (status === "pending") {
    return decision === null ? "unanswered" : "waiting";
  }
  return status === "accepted" ? "accepted" : "closed";
}

const badge = (state: State) =>
  html`<span class="status ${state === "unanswered" || state === "accepted" ? "pending" : ""}"
    >${states[state]}</span
  >`;

const arrow = html`<svg
  class="swap"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2.2"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  <path d="M3 8h17l-5-5M21 16H4l5 5" />
</svg>`;

// The other person's media can be opened only while the proposal is open or accepted.
const canSee = (offer: Offer) => offer.status === "pending" || offer.status === "accepted";

function thumb(item: Side, visible: boolean) {
  // Safari draws a frame of a video that is not playing only from a time after 0.
  const media = !visible
    ? ""
    : item.photo
      ? html`<img src="${item.photo}" alt="" loading="lazy" referrerpolicy="no-referrer" />`
      : item.video
        ? html`<video
            src="${item.video}#t=0.1"
            muted
            playsinline
            preload="metadata"
            tabindex="-1"
            aria-hidden="true"
          ></video>`
        : "";
  return html`<span class="thumb">${media}</span>`;
}

function row(offer: Offer) {
  const state = stateOf(offer);
  return html`<li>
    <a class="offer" href="/items/proposals/${offer.id}">
      <span class="pair">${thumb(offer.receive, canSee(offer))}${thumb(offer.give, true)}</span>
      <span class="words">
        ${badge(state)}
        <strong>${nameOf(offer.receive)}</strong>
        <small
          >「${nameOf(offer.give)}」と交換${offer.size > 2 ? ` · ${offer.size}人で一巡` : ""}</small
        >
      </span>
      <span class="next" aria-hidden="true">›</span>
    </a>
  </li>`;
}

export function proposalsPage(offers: ReadonlyArray<Offer>, unanswered: number) {
  const title = "交換の提案";
  const open = offers.filter((offer) => stateOf(offer) !== "closed");
  const order: ReadonlyArray<State> = ["unanswered", "waiting", "accepted"];
  const closed = offers.filter((offer) => stateOf(offer) === "closed");
  return layout(
    title,
    html`<div class="heading narrow">
        <div>
          <h1>${title}</h1>
          <p>全員が承認すると、交換が成立します。</p>
        </div>
      </div>
      <div class="narrow">
        ${
          open.length
            ? html`<ul class="offers">
                ${order.flatMap((state) => open.filter((offer) => stateOf(offer) === state)).map(row)}
              </ul>`
            : html`<div class="terms">
                いま届いている提案はありません
                <p>
                  交換できる組み合わせを15分ごとに探しています。<a href="/items/swipe">スワイプ</a
                  >で「交換したい」品を選ぶと、見つかりやすくなります。
                </p>
              </div>`
        }
        ${
          closed.length
            ? html`<details class="past">
                <summary>終了した提案（${closed.length}件）</summary>
                <ul class="offers">
                  ${closed.map(row)}
                </ul>
              </details>`
            : ""
        }
      </div>`,
    { unanswered },
  );
}

function outcome(offer: Offer) {
  if (offer.status === "accepted") {
    return html`<div class="outcome" role="status">
      <h2>交換が成立しました</h2>
      <p>
        参加者全員が承認しました。「${nameOf(offer.give)}」を渡して「${nameOf(offer.receive)}」を受け取ります。
      </p>
    </div>`;
  }
  if (offer.status === "pending") {
    return html`<div class="outcome" role="status">
      <h2>承認しました</h2>
      <p>
        ほかの${offer.size - 1}人の返事を待っています。全員が承認すると成立し、だれかが見送ると終了します。
      </p>
    </div>`;
  }
  return html`<div class="outcome" role="status">
    <h2>${offer.decision === "decline" ? "この提案を見送りました" : "この提案は終了しました"}</h2>
    <p>
      ${
        offer.status === "declined" && offer.decision !== "decline"
          ? "参加者のだれかが見送りました。"
          : offer.status === "cancelled"
            ? "品がほかの交換で成立したか、交換条件が変わりました。"
            : ""
      }あなたの品は残っています。引き続き相手を探します。
    </p>
  </div>`;
}

function side(label: string, item: Side, visible: boolean) {
  const media = !visible
    ? html`<div class="photo">動画は見られなくなりました</div>`
    : item.video
      ? html`<video
          controls
          playsinline
          preload="metadata"
          src="${item.video}#t=0.1"
          aria-label="${nameOf(item)}の動画"
        ></video>`
      : item.photo
        ? html`<div class="photo">
            <img src="${item.photo}" alt="${nameOf(item)}の写真" referrerpolicy="no-referrer" />
          </div>`
        : html`<div class="photo">画像未登録</div>`;
  return html`<article>
    ${media}
    <div class="info">
      <small>${label}</small>
      <h2>${nameOf(item)}</h2>
      ${item.title && item.description ? html`<p>${item.description}</p>` : ""}
      ${"tags" in item && Array.isArray(item.tags) ? html`<div class="tags">${item.tags.map((tag) => html`<span>${tag}</span>`)}</div>` : ""}
    </div>
  </article>`;
}

type Decision = InferOutput<typeof decision>;
const questions: Record<Decision, { button: string; title: string; note: string; style: string }> =
  {
    approve: {
      button: "承認する",
      title: "この交換を承認しますか？",
      note: "承認は取り消せません。全員が承認すると、交換が成立します。",
      style: "primary go",
    },
    decline: {
      button: "見送る",
      title: "この提案を見送りますか？",
      note: "見送りは取り消せません。この提案は、参加者全員について終了します。",
      style: "quiet",
    },
  };

// Answers cannot be changed, so each one is confirmed. A popover needs no script.
function answer(offer: Offer, value: Decision) {
  const { button, title, note, style } = questions[value];
  return html`<button type="button" class="${style}" popovertarget="${value}">${button}</button>
    <div id="${value}" popover role="dialog" aria-labelledby="${value}-title" class="confirm">
      <h2 id="${value}-title">${title}</h2>
      <p>
        「${nameOf(offer.give)}」を渡して「${nameOf(offer.receive)}」を受け取る交換です。${note}
      </p>
      <form method="post" action="/items/proposals/${offer.id}/answer" class="answers">
        <button class="${style}" name="decision" value="${value}">${button}</button>
        <button
          type="button"
          class="quiet"
          popovertarget="${value}"
          popovertargetaction="hide"
          autofocus
        >
          戻る
        </button>
      </form>
    </div>`;
}

export function proposalPage(offer: Offer, unanswered: number) {
  const { size } = offer;
  const state = stateOf(offer);
  return layout(
    `${nameOf(offer.receive)}との交換`,
    html`<div class="narrow proposal">
      <p class="back"><a href="/items/proposals">‹ 提案の一覧</a></p>
      ${badge(state)}
      <h1>${state === "unanswered" ? "この交換でどうですか？" : "交換の提案"}</h1>
      ${state === "unanswered" ? "" : outcome(offer)}
      <div class="sides">
        ${side("受け取る品", offer.receive, canSee(offer))}${arrow}${side("渡す品（あなたの品）", offer.give, true)}
      </div>
      <dl class="facts">
        <div>
          <dt>選ばれた理由</dt>
          <dd>${matchedBecause(offer)}</dd>
        </div>
        <div>
          <dt>参加する人</dt>
          <dd>
            ${size === 2 ? "あなたと相手の2人" : `あなたを含む${size}人。品物が順に一巡するため、渡す相手と受け取る相手は別の人です。`}
          </dd>
        </div>
      </dl>
      ${
        state === "unanswered"
          ? html`<p class="note">動画で品物の状態を確かめてから決めてください。</p>
              <div class="decide">${answer(offer, "approve")}${answer(offer, "decline")}</div>`
          : ""
      }
    </div>`,
    { unanswered },
  );
}

export function proposalMissingPage(unanswered: number) {
  return layout(
    "提案が見つかりません",
    html`<section class="panel">
      <h1>提案が見つかりません</h1>
      <p>品が削除されたか、別のアカウントに届いた提案です。</p>
      <p><a href="/items/proposals">提案の一覧</a>　<a href="/account">アカウントを確認</a></p>
    </section>`,
    { unanswered },
  );
}
