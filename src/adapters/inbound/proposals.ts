import { html, raw } from "hono/html";
import type { decision, Offer } from "../../modules/exchange/domain.ts";
import type { InferOutput } from "valibot";
import { layout } from "./layout.ts";
import { matchedBecause } from "./messages.ts";

type Side = Offer["give"];
const letters = new Intl.Segmenter("ja");
function brief(text: string, limit: number) {
  const all = Array.from(letters.segment(text), ({ segment }) => segment);
  return all.length > limit ? `${all.slice(0, limit).join("")}…` : text;
}
const nameOf = ({ title, description }: Side) =>
  title ?? (description ? brief(description.trim().split("\n")[0] ?? "", 30) : "名前のない品");
const quoted = (item: Side) => `「${brief(nameOf(item), 24)}」`;

const together = (clauses: ReadonlyArray<string>) =>
  clauses.map((clause) => html`<span class="clause">${clause}</span>`);
const clausesOf = (text: string) => text.split(/(?<=[。、])/u);
const sentences = (text: string) => together(clausesOf(text));

type State = "unanswered" | "waiting" | "accepted" | "closed";
function stateOf({ status, decision }: Offer): State {
  if (status === "pending") {
    return decision === null ? "unanswered" : "waiting";
  }
  return status === "accepted" ? "accepted" : "closed";
}

const othersDecided = ({ approvals, decision, size }: Offer) =>
  approvals - Number(decision === "approve") === size - 1;

const inState = (offers: ReadonlyArray<Offer>, state: State) =>
  offers
    .filter((offer) => stateOf(offer) === state)
    .toSorted((a, b) => Number(othersDecided(b)) - Number(othersDecided(a)));

const showsReceivedMedia = (offer: Offer) =>
  offer.status === "pending" || offer.status === "accepted";

const safariStillFrame = "#t=0.1";

const assets = import.meta.env.DEV
  ? html`<script type="module" src="/@vite/client"></script>
      <script type="module" src="/web/match/main.ts"></script>`
  : html`<link rel="stylesheet" href="/app/match.css" />
      <script type="module" blocking="render" src="/app/match.js"></script>`;
const page = (title: string, body: unknown, unanswered: number) =>
  layout(title, body, { unanswered }, { section: "マッチ", head: assets });

const icon = (path: string) =>
  html`<svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2.4"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    ${raw(path)}
  </svg>`;
const swapIcon = icon('<path d="M3 8h17l-5-5M21 16H4l5 5" />');

const firstLetter = (item: Side) =>
  letters.segment(nameOf(item))[Symbol.iterator]().next().value?.segment ?? "";
const letter = (item: Side) =>
  html`<span class="letter" aria-hidden="true">${firstLetter(item)}</span>`;

type Loading = "eager" | "lazy";
function picture(item: Side, visible: boolean, loading: Loading = "eager") {
  if (visible && item.photo) {
    return html`<img
      src="${item.photo}"
      data-letter="${firstLetter(item)}"
      alt=""
      loading="${loading}"
      referrerpolicy="no-referrer"
    />`;
  }
  if (visible && item.video) {
    return html`<video
      src="${item.video}${safariStillFrame}"
      data-letter="${firstLetter(item)}"
      muted
      playsinline
      preload="metadata"
      tabindex="-1"
      aria-hidden="true"
    ></video>`;
  }
  return letter(item);
}

const travels = (role: "receive" | "give", { id }: Offer) =>
  html`style="view-transition-name:${role}-${id};view-transition-class:item"`;

const tile = (
  role: "receive" | "give",
  offer: Offer,
  extra: unknown = "",
  loading: Loading = "eager",
) =>
  html`<span class="tile ${role}"
    ><span class="picture" ${travels(role, offer)}
      >${picture(offer[role], role === "give" || showsReceivedMedia(offer), loading)}</span
    >${extra}</span
  >`;

const settledBy = (offer: Offer, offers: ReadonlyArray<Offer>) =>
  offers.find(
    ({ id, status, give }) => id !== offer.id && status === "accepted" && give.id === offer.give.id,
  ) ?? null;

const seal = (label: string, size = "") =>
  html`<span class="seal ${size}" aria-hidden="true">${label}</span>`;

function remark(offer: Offer, offers: ReadonlyArray<Offer>) {
  const state = stateOf(offer);
  if (state === "unanswered") {
    return othersDecided(offer) ? "あなたの返事で成立" : null;
  }
  if (state !== "closed") {
    return null;
  }
  if (offer.status === "declined") {
    return offer.decision === "decline"
      ? "交換しないと返事しました"
      : "相手は交換しないことにしました";
  }
  return settledBy(offer, offers) ? "ほかの交換が成立しました" : "この交換は選べなくなりました";
}

function row(offer: Offer, offers: ReadonlyArray<Offer>, loading: Loading) {
  const state = stateOf(offer);
  const note = remark(offer, offers);
  const theirs = state === "unanswered" && othersDecided(offer) ? seal("済", "small") : "";
  const mine = state === "waiting" ? seal("済", "small") : "";
  return html`<li>
    <a class="row" href="/items/proposals/${offer.id}">
      <span class="pair" aria-hidden="true"
        >${tile("receive", offer, theirs, loading)}${tile("give", offer, mine, loading)}${state === "accepted" ? seal("成立", "middle") : html`<span class="between">${swapIcon}</span>`}</span
      >
      <span class="words">
        ${note && html`<em>${note}</em>`}<strong>${nameOf(offer.receive)}</strong>
        <small>渡す品：${nameOf(offer.give)}</small>
      </span>
      <span class="next" aria-hidden="true">${icon('<path d="m9 5 7 7-7 7" />')}</span>
    </a>
  </li>`;
}

const groups: ReadonlyArray<{ state: State; title: string }> = [
  { state: "unanswered", title: "あなたが決める" },
  { state: "waiting", title: "相手の返事待ち" },
  { state: "accepted", title: "成立した交換" },
];

const rowsOnFirstScreen = 4;

type Stock = "ready" | "draft" | "none";
const beginnings: Record<Stock, { text: string; href: string; label: string }> = {
  ready: {
    text: "お互いの品を「ほしい」と思うと、ここに並びます。",
    href: "/items/swipe",
    label: "スワイプで探す",
  },
  draft: {
    text: "あと一歩です。登録した品の交換条件を決めると、相手を探せます。",
    href: "/items/mine",
    label: "自分の品を見る",
  },
  none: {
    text: "渡す品を登録しましょう。お互いに「ほしい」と思うと、ここに並びます。",
    href: "/guide",
    label: "登録のしかたを見る",
  },
};

export function proposalsPage(offers: ReadonlyArray<Offer>, unanswered: number, stock: Stock) {
  const { text, href, label } = beginnings[stock];
  const closed = inState(offers, "closed");
  const open = groups.flatMap(({ state, title }) => {
    const members = inState(offers, state);
    return members.length ? [{ state, title, members }] : [];
  });
  const onFirstScreen = new Set(open.flatMap(({ members }) => members).slice(0, rowsOnFirstScreen));
  const pending = offers.filter(({ status }) => status === "pending");
  const contested = new Set(pending.map(({ give }) => give.id)).size < pending.length;
  return page(
    "マッチ",
    html`<div class="matches">
      <h1>マッチ</h1>
      ${contested ? html`<p class="hint">${sentences("同じ品のマッチは、先に2人の返事がそろった1件だけが成立します。")}</p>` : ""}
      ${
        open.length
          ? open.map(
              ({ state, title, members }) =>
                html`<section class="group ${state}">
                  <h2>${title}</h2>
                  <ul>
                    ${members.map((offer) => row(offer, offers, onFirstScreen.has(offer) ? "eager" : "lazy"))}
                  </ul>
                </section>`,
            )
          : html`<section class="none">
              <div class="pair" aria-hidden="true">
                <span class="tile receive"><span class="picture"></span></span
                ><span class="tile give"><span class="picture"></span></span
                ><span class="between">${swapIcon}</span>
              </div>
              <h2>
                ${closed.length ? "いま進んでいるマッチはありません" : "まだマッチはありません"}
              </h2>
              <p>${sentences(text)}</p>
              <a class="primary link" href="${href}">${label}</a>
            </section>`
      }
      ${
        closed.length
          ? html`<details class="closed">
              <summary>終了したマッチ（${closed.length}件）</summary>
              <ul>
                ${closed.map((offer) => row(offer, offers, "lazy"))}
              </ul>
            </details>`
          : ""
      }
    </div>`,
    unanswered,
  );
}

function media(item: Side) {
  if (item.video) {
    return html`<video
      controls
      playsinline
      preload="metadata"
      src="${item.video}${safariStillFrame}"
      ${item.photo ? html`poster="${item.photo}"` : ""}
      data-letter="${firstLetter(item)}"
      aria-label="${nameOf(item)}の動画"
    ></video>`;
  }
  return item.photo
    ? html`<img
        src="${item.photo}"
        data-letter="${firstLetter(item)}"
        alt="${nameOf(item)}の写真"
        referrerpolicy="no-referrer"
      />`
    : letter(item);
}

const about = (item: Side) =>
  item.description && item.description !== nameOf(item) ? html`<p>${item.description}</p>` : "";

const handover = "成立しても、受け渡しはまだできません。";
type Decision = InferOutput<typeof decision>;
type Question = {
  title: string;
  notes: ReadonlyArray<ReadonlyArray<string>>;
  button: string;
  stay: string;
};
const styles: Record<Decision, string> = { approve: "primary go", decline: "primary" };

function confirmation(offer: Offer, value: Decision, { title, notes, button, stay }: Question) {
  return html`<div
    id="${value}"
    popover
    tabindex="-1"
    autofocus
    role="dialog"
    aria-labelledby="${value}-title"
    class="confirm"
  >
    <h2 id="${value}-title">${title}</h2>
    ${notes.map((note) => html`<p>${together(note)}</p>`)}
    <p class="problem" data-problem role="alert"></p>
    <form method="post" action="/items/proposals/${offer.id}/answer">
      <button class="${styles[value]}" name="decision" value="${value}">${button}</button>
      <button type="button" class="quiet" popovertarget="${value}" popovertargetaction="hide">
        ${stay}
      </button>
    </form>
  </div>`;
}

function question(offer: Offer, rivals: number) {
  const { give, receive } = offer;
  const decided = othersDecided(offer);
  const consequence = [
    decided ? "決めるとすぐに成立し" : "相手も決めると成立し",
    rivals ? `、渡す品のほかのマッチ${rivals}件は終わります。` : "ます。",
  ].join("");
  const final = "一度決めると取り消せません。";
  return html`<header class="ask">
      <h1>この交換でどうですか？</h1>
      ${decided ? html`<p class="ready">${seal("済", "small")}相手は「交換する」と決めました</p>` : ""}
    </header>
    <article class="receive">
      <div class="view" ${travels("receive", offer)}>${media(receive)}</div>
      <div class="about">
        <small>受け取る</small>
        <h2>${nameOf(receive)}</h2>
        ${about(receive)}
        ${receive.tags.length ? html`<div class="tags">${receive.tags.map((tag) => html`<span>${tag}</span>`)}</div>` : ""}
      </div>
    </article>
    <article class="give">
      <span class="between" aria-hidden="true">${swapIcon}</span>
      <span class="picture" ${travels("give", offer)}>${picture(give, true)}</span>
      <div>
        <small>渡す</small>
        <h2>${nameOf(give)}</h2>
      </div>
    </article>
    <p class="notes">${matchedBecause(offer)}</p>
    <section class="decide" aria-label="返事">
      <p class="fine">
        ${sentences(consequence)}<strong class="clause">${final}</strong>${sentences(handover)}
      </p>
      <p class="problem" data-problem role="alert"></p>
      <button type="button" class="skip" popovertarget="decline">
        ${icon('<path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />')}交換しない
      </button>
      <button type="button" class="slide" popovertarget="approve">
        <span data-fill></span>
        <span class="goal">${picture(receive, true)}</span>
        <span data-label>交換する</span>
        <span data-knob>${picture(give, true)}</span>
      </button>
      ${confirmation(offer, "approve", {
        title: "この交換に決めますか？",
        notes: [
          [`${quoted(give)}を渡して`, `${quoted(receive)}を受け取ります。`],
          clausesOf(consequence),
          [final],
          clausesOf(handover),
        ],
        button: "交換する",
        stay: "まだ考える",
      })}
      ${confirmation(offer, "decline", {
        title: "この交換をやめますか？",
        notes: [["相手とのマッチが終わります。", "元には戻せません。"]],
        button: "交換しない",
        stay: "まだ考える",
      })}
    </section>`;
}

type Outcome = { title: string; text: string };
function outcomeOf(offer: Offer, settled: Offer | null, rivals: number): Outcome {
  if (offer.status === "accepted") {
    return {
      title: "交換が成立しました",
      text:
        offer.size === 2
          ? "おめでとうございます。2人とも「交換する」を選びました。"
          : `${offer.size}人で順に渡す交換です。渡す相手と受け取る相手は別の人です。`,
    };
  }
  if (offer.status === "pending") {
    return {
      title: "相手の返事待ちです",
      text: `相手も決めると成立します。${rivals ? "先にほかの交換が成立すると、これは終わります。" : ""}お知らせは届かないので、ときどき見に来てください。`,
    };
  }
  if (offer.decision === "decline") {
    return { title: "この交換をやめました", text: "ほかの「ほしい」を探してみましょう。" };
  }
  if (settled) {
    return {
      title: "ほかの交換が成立しました",
      text: `${quoted(offer.give)}は${quoted(settled.receive)}と交換します。`,
    };
  }
  return {
    title: "このマッチは終わりました",
    text:
      offer.status === "declined"
        ? "相手は、今回は交換しないことにしました。ほかの「ほしい」を探してみましょう。"
        : "相手の品が先にほかの人と交換されたか、どちらかの希望や条件が変わりました。",
  };
}

const blank = html`<span class="seal blank" aria-hidden="true"></span>`;

type Context = { settled: Offer | null; next: Offer | null; rivals: number; stock: Stock };

function onward({ settled, next, stock }: Context) {
  if (settled) {
    return { href: `/items/proposals/${settled.id}`, label: "成立した交換を見る" };
  }
  if (next) {
    return { href: `/items/proposals/${next.id}`, label: "次のマッチを決める" };
  }
  const further: Record<Stock, { href: string; label: string }> = {
    ready: { href: "/items/swipe", label: "スワイプを続ける" },
    draft: { href: "/items/mine", label: "次に渡す品の条件を決める" },
    none: { href: "/guide", label: "次に渡す品を登録する" },
  };
  return further[stock];
}

function result(offer: Offer, context: Context) {
  const { title, text } = outcomeOf(offer, context.settled, context.rivals);
  const state = stateOf(offer);
  const { href, label } = onward(context);
  const seals = {
    receive: state === "accepted" ? seal("済") : state === "waiting" ? blank : "",
    give: state === "accepted" || state === "waiting" ? seal("済") : "",
  };
  const side = (role: "receive" | "give", words: string) =>
    html`<figure>
      ${tile(role, offer, seals[role])}
      <figcaption><small>${words}</small>${nameOf(offer[role])}</figcaption>
    </figure>`;
  return html`<section class="result">
      <div class="pair">
        ${side("receive", "受け取る")}${side("give", "渡す")}
        ${state === "accepted" ? seal("成立", "big") : html`<span class="between" aria-hidden="true">${swapIcon}</span>`}
      </div>
      <div class="told">
        <h1 tabindex="-1">${title}</h1>
        <p>${sentences(text)}</p>
      </div>
    </section>
    ${state === "accepted" ? html`<p class="handover">${sentences(handover)}</p>` : ""}
    <a class="primary link" href="${href}">${label}</a>
    ${
      showsReceivedMedia(offer)
        ? html`<article class="receive again ${offer.receive.video ? "" : "still"}">
            <div class="view">${media(offer.receive)}</div>
            <div class="about">
              <small>受け取る</small>
              <h2>${nameOf(offer.receive)}</h2>
              ${about(offer.receive)}
            </div>
          </article>`
        : ""
    }`;
}

export function proposalPage(
  offer: Offer,
  offers: ReadonlyArray<Offer>,
  unanswered: number,
  stock: Stock,
) {
  const state = stateOf(offer);
  const rivals = offers.filter(
    ({ id, status, give }) => id !== offer.id && status === "pending" && give.id === offer.give.id,
  ).length;
  const next = inState(offers, "unanswered").find(({ id }) => id !== offer.id) ?? null;
  const settled = state === "closed" ? settledBy(offer, offers) : null;
  return page(
    `${nameOf(offer.receive)}とのマッチ`,
    html`<div
      class="match ${state}"
      data-match="${offer.id}"
      data-state="${state}"
      data-version="${offer.status}-${offer.approvals}"
    >
      <p class="back">
        <a href="/items/proposals">${icon('<path d="m15 5-7 7 7 7" />')}マッチ</a>
      </p>
      ${state === "unanswered" ? question(offer, rivals) : result(offer, { settled, next, rivals, stock })}
    </div>`,
    unanswered,
  );
}

export function proposalMissingPage(unanswered: number) {
  return page(
    "マッチが見つかりません",
    html`<section class="panel">
      <h1>マッチが見つかりません</h1>
      <p>品が削除されたか、別のアカウントのマッチです。</p>
      <p><a href="/items/proposals">マッチの一覧</a>　<a href="/account">アカウントを確認</a></p>
    </section>`,
    unanswered,
  );
}
