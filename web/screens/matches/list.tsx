import type { MatchesData, Offer } from "../../contract.ts";
import { buttonStyle } from "../../ui/button.ts";
import { Clauses } from "../../ui/clauses.tsx";
import { titleTop } from "../../ui/frame-style.ts";
import { NextIcon, SwapIcon } from "../../ui/icons.tsx";
import { nameOf } from "../../ui/item.ts";
import { Link } from "../../ui/navigation.tsx";
import type { Urgency } from "../../ui/picture.tsx";
import { Seal } from "../../ui/seal.tsx";
import { inState, othersDecided, anyCompeting, stateOf } from "./model.ts";
import type { State } from "./model.ts";
import { Between, Tile } from "./pair.tsx";
import { beginnings, remarkOn } from "./words.ts";

const groups: ReadonlyArray<{ state: State; title: string }> = [
  { state: "unanswered", title: "あなたが決める" },
  { state: "waiting", title: "相手の返事待ち" },
  { state: "accepted", title: "成立した交換" },
];
const rowsOnFirstScreen = 4;

const rowLooks: Record<State, { row: string; pair: string; name: string }> = {
  unanswered: {
    row: "bg-card py-18",
    pair: "w-128 max-tablet:w-116 max-[23.75rem]:w-104",
    name: "text-subtitle max-tablet:text-name",
  },
  waiting: { row: "bg-card py-12", pair: "w-104", name: "text-base" },
  accepted: { row: "bg-card py-12", pair: "w-104", name: "text-base" },
  closed: { row: "bg-card/50 py-12", pair: "w-104", name: "text-base" },
};

type RowProps = {
  offer: Offer;
  offers: ReadonlyArray<Offer>;
  moving: boolean;
  needed: Urgency;
  onOpen: (id: string) => void;
};

function Row({ offer, offers, moving, needed, onOpen }: RowProps) {
  const state = stateOf(offer);
  const look = rowLooks[state];
  const remark = remarkOn(offer, offers);
  return (
    <li>
      <Link
        href={`/items/proposals/${offer.id}`}
        ready
        onClick={() => onOpen(offer.id)}
        className={`group flex flex-wrap items-center gap-18 rounded-track pr-16 pl-14 wrap-anywhere transition-transform pressed:scale-985 max-tablet:gap-16 max-[23.75rem]:gap-12 ${look.row}`}
      >
        <span aria-hidden="true" className={`relative m-2 grid flex-none grid-cols-2 ${look.pair}`}>
          <Tile role="receive" offer={offer} moving={moving} needed={needed}>
            {state === "unanswered" && othersDecided(offer) ? (
              <Seal label="済" size="small" className="absolute -bottom-2 -left-1 z-3 rotate-8" />
            ) : null}
          </Tile>
          <Tile role="give" offer={offer} moving={moving} needed={needed}>
            {state === "waiting" ? (
              <Seal
                label="済"
                size="small"
                className="absolute -right-1 -bottom-2 z-3 -rotate-12"
              />
            ) : null}
          </Tile>
          {state === "accepted" ? (
            <Seal label="成立" size="middle" className="absolute inset-0 z-3 m-auto -rotate-10" />
          ) : (
            <Between
              live={state === "unanswered"}
              className="absolute inset-0 m-auto size-28 text-[min(1rem,20px)]"
            />
          )}
        </span>
        <span className="grid min-w-0 flex-[1_1_7rem] gap-2">
          {remark ? (
            <em
              className={`font-display text-label font-bold not-italic ${state === "closed" ? "text-sub" : "text-trade"}`}
            >
              {remark}
            </em>
          ) : null}
          <strong
            className={`name-lines-2 font-display underline-offset-4 group-hover:underline ${look.name}`}
          >
            {nameOf(offer.receive)}
          </strong>
          <small className="truncate text-note text-sub tiny:whitespace-normal">
            渡す品：{nameOf(offer.give)}
          </small>
        </span>
        <NextIcon className="text-[1.125rem] text-sub max-tablet:hidden" />
      </Link>
    </li>
  );
}

function Beginning({ stock, afterClosed }: { stock: MatchesData["stock"]; afterClosed: boolean }) {
  const { text, href, label } = beginnings[stock];
  const seat = "aspect-4/5 rounded-track border-2 border-dashed border-faint";
  return (
    <section className="grid justify-items-center px-12 pt-[7vh] pb-40 text-center">
      <div aria-hidden="true" className="relative mb-34 grid w-200 grid-cols-2 gap-6">
        <span className={`-rotate-4 ${seat}`} />
        <span className={`rotate-4 ${seat}`} />
        <span className="absolute inset-0 m-auto grid size-44 place-items-center rounded-full bg-card text-[min(1.5rem,32px)] text-sub">
          <SwapIcon />
        </span>
      </div>
      <h2 className="mb-6 text-title">
        {afterClosed ? "いま進んでいるマッチはありません" : "まだマッチはありません"}
      </h2>
      <p className="max-w-364 text-body text-balance text-sub">
        <Clauses of={text} />
      </p>
      <Link href={href} ready className={`mt-22 ${buttonStyle("ink")}`}>
        {label}
      </Link>
    </section>
  );
}

export function MatchList({
  data: { offers, stock },
  lastOpened,
  onOpen,
}: {
  data: MatchesData;
  lastOpened: string | null;
  onOpen: (id: string) => void;
}) {
  const closed = inState(offers, "closed");
  const open = groups.flatMap((group) => {
    const members = inState(offers, group.state);
    return members.length ? [{ ...group, members }] : [];
  });
  const early = new Set(open.flatMap(({ members }) => members).slice(0, rowsOnFirstScreen));
  const row = (offer: Offer) => (
    <Row
      key={offer.id}
      offer={offer}
      offers={offers}
      moving={offer.id === lastOpened}
      needed={early.has(offer) ? "soon" : "later"}
      onOpen={onOpen}
    />
  );
  return (
    <div className={titleTop}>
      <h1 tabIndex={-1} className="mb-20">
        マッチ
      </h1>
      {anyCompeting(offers) ? (
        <p className="-mt-10 mb-24 text-body text-sub">
          <Clauses of="同じ品のマッチは、先に2人の返事がそろった1件だけが成立します。" />
        </p>
      ) : null}
      {open.length ? (
        open.map(({ state, title, members }) => (
          <section key={state} className="mb-32">
            <h2 className={`mb-10 text-base ${state === "unanswered" ? "" : "text-sub"}`}>
              {title}
            </h2>
            <ul className="grid gap-10 wide:grid-cols-2">{members.map(row)}</ul>
          </section>
        ))
      ) : (
        <Beginning stock={stock} afterClosed={closed.length > 0} />
      )}
      {closed.length ? (
        <details
          className="group/closed"
          open={closed.some(({ id }) => id === lastOpened) || undefined}
        >
          <summary className="flex min-h-44 list-none items-center gap-10 font-display font-bold text-sub [&::-webkit-details-marker]:hidden">
            <NextIcon className="transition-transform duration-160 group-open/closed:rotate-90" />
            終了したマッチ（{closed.length}件）
          </summary>
          <ul className="grid gap-10 wide:grid-cols-2">{closed.map(row)}</ul>
        </details>
      ) : null}
    </div>
  );
}
