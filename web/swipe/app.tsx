import { Button } from "@ui-sdk/react/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectLabel,
  SelectTrigger,
} from "@ui-sdk/react/select";
import { Toast, ToastAction, ToastRegion, ToastTitle } from "@ui-sdk/react/toast";
import { useState } from "react";
import { nameOf } from "./client.ts";
import type { Card, Client, PageData } from "./client.ts";
import { SwipeDeck } from "./deck.tsx";
import { CheckIcon, ChevronIcon, SwapIcon } from "./icons.tsx";
import { Media } from "./media.tsx";
import { toaster, useSwipeSession } from "./session.ts";
import { DetailSheet, LikesSheet, MatchDialog } from "./sheets.tsx";

const hintKey = "swipe-hint";
function firstVisit() {
  try {
    const first = localStorage.getItem(hintKey) === null;
    localStorage.setItem(hintKey, "shown");
    return first;
  } catch {
    // Storage can be blocked; swiping works without the hint.
    return false;
  }
}

function OfferPicker({
  offers,
  offer,
  onChange,
}: {
  offers: ReadonlyArray<Card>;
  offer: Card;
  onChange: (id: string) => void;
}) {
  const face = (
    <>
      <span data-thumb>
        <Media item={offer} />
      </span>
      <span data-offer-text>
        <small>渡す品</small>
        <span>{nameOf(offer)}</span>
      </span>
    </>
  );
  if (offers.length === 1) {
    return <div data-offer>{face}</div>;
  }
  return (
    <Select
      value={offer.id}
      onValueChange={(id) => id && id !== offer.id && onChange(id)}
      items={offers.map((item) => ({ value: item.id, label: nameOf(item) }))}
      presentation="auto"
    >
      <SelectLabel data-hidden>渡す品</SelectLabel>
      <SelectTrigger data-offer>
        {face}
        <ChevronIcon />
      </SelectTrigger>
      <SelectContent>
        {offers.map((item) => (
          <SelectItem key={item.id} value={item.id}>
            <span data-thumb>
              <Media item={item} />
            </span>
            <span>{nameOf(item)}</span>
            <SelectItemIndicator>
              <CheckIcon />
            </SelectItemIndicator>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function NoOffer({ drafts }: { drafts: number }) {
  return (
    <section data-message>
      <SwapIcon />
      <h1>{drafts ? "あと一歩で始められます" : "まず、渡す品を登録しましょう"}</h1>
      <p>
        {drafts
          ? "登録済みの品に交換条件がありません。AIに「交換条件を相談したい」と伝えると、スワイプで相手を探せるようになります。"
          : "ChatGPTやMuseに「出品したい」と伝えて、届いたリンクで動画を撮るだけです。"}
      </p>
      <a data-button="primary" href={drafts ? "/items/mine" : "/guide"}>
        {drafts ? "自分の商品を見る" : "使い方を見る"}
      </a>
    </section>
  );
}

export function App({
  data,
  client,
  hint = firstVisit,
}: {
  data: PageData;
  client: Client;
  hint?: () => boolean;
}) {
  const session = useSwipeSession(data, client);
  const [showHint, setShowHint] = useState(hint);
  const [holding, setHolding] = useState(false);
  const [detail, setDetail] = useState<Card | null>(null);
  const offer = data.offers.find(({ id }) => id === session.shownOfferId) ?? null;
  return (
    <div data-app>
      <header>
        <a data-brand href="/items" aria-label="swap-item">
          <SwapIcon />
        </a>
        <nav>
          <a href="/items/swipe" aria-current="page">
            スワイプ
          </a>
          <a href="/items">一覧</a>
          <a href="/items/mine">自分の商品</a>
        </nav>
        {offer ? <LikesSheet likes={session.likes} onRemove={session.unlike} /> : null}
      </header>
      <main>
        {offer ? (
          <>
            <OfferPicker
              offers={data.offers}
              offer={offer}
              onChange={(id) => {
                setShowHint(false);
                session.changeOffer(id);
              }}
            />
            <SwipeDeck
              key={session.offerId}
              entries={session.entries}
              index={session.index}
              onDecide={session.decide}
              onUndo={session.undo}
              onOpen={(key) =>
                setDetail(session.entries.find((entry) => entry.key === key)?.card ?? null)
              }
              onHoldingChange={setHolding}
              hint={showHint}
              loading={session.loading}
              empty={
                session.hasMore ? (
                  <section data-message role="status">
                    <h1 tabIndex={-1}>次の品を探しています</h1>
                  </section>
                ) : (
                  <section data-message>
                    <h1 tabIndex={-1}>
                      {session.entries.length ? "全部見ました" : "いま見られる品はありません"}
                    </h1>
                    <p>
                      新しい品は出品されるとここに出てきます。候補に入れた品は、15分ごとの探索で交換相手を探します。
                    </p>
                    <Button
                      data-button="quiet"
                      disabled={session.loading}
                      onClick={session.startOver}
                    >
                      見送った品をもう一度見る
                    </Button>
                  </section>
                )
              }
            />
          </>
        ) : (
          <NoOffer drafts={data.drafts} />
        )}
      </main>
      <DetailSheet card={detail} onClose={() => setDetail(null)} />
      {/* A match waits until the finger is off the next card. */}
      <MatchDialog
        match={holding || detail ? null : session.match}
        offer={offer}
        onClose={session.closeMatch}
      />
      <ToastRegion toaster={toaster} side="top" align="center">
        {() => (
          <Toast>
            <ToastTitle />
            <ToastAction />
          </Toast>
        )}
      </ToastRegion>
    </div>
  );
}
