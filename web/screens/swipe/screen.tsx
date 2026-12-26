import { useState } from "react";
import type { ReactNode } from "react";
import type { DealtCard, Item, SwipeData } from "../../contract.ts";
import { buttonStyle } from "../../ui/button.ts";
import { Header, Shortcuts } from "../../ui/header.tsx";
import { Clauses } from "../../ui/clauses.tsx";
import { useHydrated } from "../../ui/hydrated.ts";
import { ChevronIcon } from "../../ui/icons.tsx";
import { ItemSelect } from "../../ui/item-select.tsx";
import { detailsOf, nameOf } from "../../ui/item.ts";
import { Link } from "../../ui/navigation.tsx";
import { Thumbnail } from "../../ui/picture.tsx";
import { Tags } from "../../ui/tags.tsx";
import { Toasts } from "../../ui/toast.tsx";
import type { SwipeClient } from "./client.ts";
import { SwipeDeck, WantsYours } from "./deck.tsx";
import { DetailSheet } from "./detail-sheet.tsx";
import { LikesSheet } from "./likes-sheet.tsx";
import { MatchDialog } from "./match-dialog.tsx";
import { useSwipeSession } from "./session.ts";
import { outlookOf } from "./words.ts";

const hintKey = "swipe-hint";
function firstVisit() {
  try {
    const first = localStorage.getItem(hintKey) === null;
    localStorage.setItem(hintKey, "shown");
    return first;
  } catch {
    return false;
  }
}

const seat =
  "relative col-start-1 row-start-1 grid w-72 justify-items-center gap-5 self-end justify-self-center font-display text-[min(0.6875rem,6vw)] leading-[1rem] font-bold whitespace-nowrap";

function OfferPicker({
  offers,
  offer,
  onChange,
}: {
  offers: ReadonlyArray<Item>;
  offer: Item;
  onChange: (id: string) => void;
}) {
  const tile = (
    <>
      <span className="size-68 overflow-hidden rounded-photo border-3 border-card bg-well text-[min(1.625rem,34px)] shadow-key narrow:size-60 short:size-54">
        <Thumbnail item={offer} />
      </span>
      渡す品
    </>
  );
  if (offers.length === 1) {
    return (
      <div className={seat}>
        {tile}
        <span className="sr-only">{nameOf(offer)}</span>
      </div>
    );
  }
  return (
    <ItemSelect
      items={offers}
      selected={offer}
      label="渡す品"
      className={`${seat} transition-transform pressed:scale-96`}
      onChange={onChange}
    >
      {tile}
      <span className="absolute top-48 -right-2 grid size-24 place-items-center rounded-full border-2 border-paper bg-ink text-[min(1rem,20px)] text-card narrow:top-40 short:top-34 short:right-4">
        <ChevronIcon />
      </span>
    </ItemSelect>
  );
}

const keys = [
  { key: "←", does: "見送る" },
  { key: "→", does: "ほしい" },
  { key: "↑", does: "詳細" },
  { key: "Backspace", does: "戻す" },
];

function SidePanel({ card }: { card: DealtCard }) {
  const about = detailsOf(card);
  return (
    <aside
      aria-label="この品について"
      className="hidden max-h-full overflow-y-auto px-4 pt-[min(12vh,100px)] pb-4 wrap-anywhere wide:col-start-2 wide:row-start-1 wide:block"
    >
      <div className="min-h-23">
        <WantsYours card={card} />
      </div>
      <h2 className="mt-4 text-hero tracking-tight">{nameOf(card)}</h2>
      {about ? <p className="mt-8 whitespace-pre-line text-sub">{about}</p> : null}
      <Tags tags={card.tags} className="mt-16" />
      <p className="mt-20 border-t border-line pt-16 text-body text-sub">
        <Clauses of={outlookOf(card)} />
      </p>
      <dl className="mt-28 flex flex-wrap gap-x-18 gap-y-10 font-display text-label font-bold text-sub">
        {keys.map(({ key, does }) => (
          <div key={key} className="flex items-center gap-7">
            <dt>
              <kbd className="inline-grid min-h-26 min-w-26 place-items-center rounded-chip bg-card px-7 font-display text-ink shadow-[0_1px_0_1px_var(--color-line)]">
                {key}
              </kbd>
            </dt>
            <dd>{does}</dd>
          </div>
        ))}
      </dl>
    </aside>
  );
}

function Message({
  title,
  text,
  live = false,
  children,
}: {
  title: string;
  text?: string;
  live?: boolean;
  children?: ReactNode;
}) {
  return (
    <section
      data-message
      role={live ? "status" : undefined}
      className="pointer-events-auto mx-auto grid h-full max-w-340 content-center-safe justify-items-center gap-10 overflow-y-auto py-6 text-center text-balance text-sub wrap-anywhere"
    >
      <h1
        tabIndex={-1}
        className="text-[min(1.5rem,12vw)] leading-[1.4] tracking-tight text-ink outline-none"
      >
        {title}
      </h1>
      {text ? (
        <p className="text-balance">
          <Clauses of={text} />
        </p>
      ) : null}
      {children}
    </section>
  );
}

function NoOffer({ unpublished }: { unpublished: number }) {
  return unpublished ? (
    <Message
      title="あと一歩で始められます"
      text="登録した品が非公開です。AIに「登録した品を公開して」と伝えると、スワイプで相手を探せるようになります。"
    >
      <a href="/items/mine" className={`mt-12 ${buttonStyle("ink")}`}>
        自分の品を見る
      </a>
    </Message>
  ) : (
    <Message
      title="まず、渡す品を登録しましょう"
      text="ChatGPTやMuseに「出品したい」と伝えて、届いたリンクで動画を撮るだけです。"
    >
      <a href="/guide" className={`mt-12 ${buttonStyle("ink")}`}>
        使い方を見る
      </a>
    </Message>
  );
}

function OneScreen({ children }: { children: ReactNode }) {
  return (
    <div
      data-one-screen
      className="grid h-dvh min-h-[max(460px,16.5rem)] flat:min-h-[340px] grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] overflow-clip pt-[env(safe-area-inset-top,0px)] pr-[env(safe-area-inset-right,0px)] pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)]"
    >
      {children}
    </div>
  );
}

type Outside = Parameters<typeof useSwipeSession>[2];
const nobodyOutside: Outside = {
  onOfferChange: () => undefined,
  onMatchesChanged: () => undefined,
  onLeave: () => undefined,
};

export function SwipeScreen({
  data,
  client,
  outside = nobodyOutside,
  hint = firstVisit,
}: {
  data: SwipeData;
  client: SwipeClient;
  outside?: Outside;
  hint?: () => boolean;
}) {
  const session = useSwipeSession(data, client, outside);
  const [showHint, setShowHint] = useState(hint);
  const hydrated = useHydrated();
  const [holding, setHolding] = useState(false);
  const [opened, setOpened] = useState<string | null>(null);
  const offer = data.offers.find(({ id }) => id === session.shownOfferId) ?? null;
  const top = session.entries[session.index] ?? null;
  const detail = top && top.key === opened ? top.card : null;
  const empty = session.hasMore ? (
    <Message title="次の品を探しています" live />
  ) : (
    <Message
      title={session.entries.length ? "全部見ました" : "いま見られる品はありません"}
      text={
        session.unanswered
          ? `あなたが決めるマッチが${session.unanswered}件あります。`
          : "新しく出品された品は、ここに並びます。"
      }
    >
      {session.unanswered ? (
        <Link href="/items/proposals" ready className={`mt-12 ${buttonStyle("trade")}`}>
          マッチを見る
        </Link>
      ) : null}
      {session.hasPassed ? (
        <button
          type="button"
          disabled={session.loading}
          onClick={session.startOver}
          className={`mt-12 ${buttonStyle("quiet")}`}
        >
          見送った品をもう一度見る
        </button>
      ) : null}
    </Message>
  );
  return (
    <OneScreen>
      <Header section="swipe" unanswered={session.unanswered}>
        {offer ? (
          <>
            <div inert={!hydrated} className="transition-opacity inert:opacity-60">
              <LikesSheet offer={offer} likes={session.likes} onRemove={session.unlike} />
            </div>
            <div className="ml-12 hidden items-center wide:flex">
              <Shortcuts />
            </div>
          </>
        ) : (
          <Shortcuts />
        )}
      </Header>
      <main
        className={`grid min-h-0 grid-cols-[minmax(0,420px)] grid-rows-[minmax(0,780px)] place-content-center px-16 pt-4 pb-12 narrow:px-10 ${top ? "wide:grid-cols-[minmax(0,420px)_minmax(0,340px)] wide:gap-x-64" : ""} wide:grid-rows-[minmax(0,720px)]`}
      >
        {offer ? (
          <>
            {top ? (
              <h1 tabIndex={-1} className="sr-only">
                スワイプで探す
              </h1>
            ) : null}
            <SwipeDeck
              key={session.offerId}
              entries={session.entries}
              index={session.index}
              onDecide={session.decide}
              onUndo={session.undo}
              onOpen={setOpened}
              onHoldingChange={setHolding}
              hint={showHint}
              loading={session.loading}
              empty={empty}
            />
            <div inert={!hydrated} className="contents inert:*:opacity-60">
              {" "}
              <OfferPicker
                offers={data.offers}
                offer={offer}
                onChange={(id) => {
                  setShowHint(false);
                  session.changeOffer(id);
                }}
              />
            </div>
            {top ? <SidePanel card={top.card} /> : null}
          </>
        ) : (
          <NoOffer unpublished={data.unpublished} />
        )}
      </main>
      <noscript>
        <p className="p-20 text-center">
          スワイプにはJavaScriptが必要です。<a href="/items">一覧で見る</a>
        </p>
      </noscript>
      <DetailSheet
        card={detail}
        onClose={() => setOpened(null)}
        onDecide={(decision) => {
          if (opened) {
            session.decide(opened, decision);
          }
          setOpened(null);
        }}
      />
      <MatchDialog
        match={holding || detail ? null : session.match}
        offer={offer}
        onClose={session.closeMatch}
      />
      <Toasts />
    </OneScreen>
  );
}
