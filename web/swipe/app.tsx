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
import type { Card, Client, DealtCard, PageData } from "./client.ts";
import { SwipeDeck, WantsYours } from "./deck.tsx";
import { CheckIcon, ChevronIcon, SwapIcon } from "./icons.tsx";
import { Thumbnail } from "./media.tsx";
import { toaster, useSwipeSession } from "./session.ts";
import { DetailSheet, LikesSheet, MatchDialog, Tags } from "./sheets.tsx";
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

function OfferPicker({
  offers,
  offer,
  onChange,
}: {
  offers: ReadonlyArray<Card>;
  offer: Card;
  onChange: (id: string) => void;
}) {
  const tile = (
    <>
      <span data-tile="offer">
        <Thumbnail item={offer} />
      </span>
      渡す品
    </>
  );
  if (offers.length === 1) {
    return (
      <div data-offer>
        {tile}
        <span data-hidden>{nameOf(offer)}</span>
      </div>
    );
  }
  return (
    <Select
      value={offer.id}
      onValueChange={(id) => id && id !== offer.id && onChange(id)}
      items={offers.map((item) => ({ value: item.id, label: nameOf(item) }))}
      presentation="auto"
    >
      <SelectTrigger data-offer aria-label={`渡す品 ${nameOf(offer)}`}>
        {tile}
        <span data-change>
          <ChevronIcon />
        </span>
      </SelectTrigger>
      <SelectContent>
        <SelectLabel>渡す品を選ぶ</SelectLabel>
        {offers.map((item) => (
          <SelectItem key={item.id} value={item.id}>
            <span data-thumb>
              <Thumbnail item={item} />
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

function SidePanel({ card }: { card: DealtCard }) {
  return (
    <aside data-panel aria-label="この品について">
      <WantsYours card={card} />
      <h2>{nameOf(card)}</h2>
      {card.title && card.description ? <p data-about>{card.description}</p> : null}
      <Tags card={card} />
      <p data-outlook>{outlookOf(card)}</p>
      <dl data-keys>
        <div>
          <dt>
            <kbd>←</kbd>
          </dt>
          <dd>見送る</dd>
        </div>
        <div>
          <dt>
            <kbd>→</kbd>
          </dt>
          <dd>ほしい</dd>
        </div>
        <div>
          <dt>
            <kbd>↑</kbd>
          </dt>
          <dd>詳細</dd>
        </div>
        <div>
          <dt>
            <kbd>Backspace</kbd>
          </dt>
          <dd>戻す</dd>
        </div>
      </dl>
    </aside>
  );
}

function NoOffer({ unpublished }: { unpublished: number }) {
  return (
    <section data-message>
      <h1>{unpublished ? "あと一歩で始められます" : "まず、渡す品を登録しましょう"}</h1>
      <p>
        {unpublished
          ? "登録した品が非公開です。AIに「登録した品を公開して」と伝えると、スワイプで相手を探せるようになります。"
          : "ChatGPTやMuseに「出品したい」と伝えて、届いたリンクで動画を撮るだけです。"}
      </p>
      <a data-button="primary" href={unpublished ? "/items/mine" : "/guide"}>
        {unpublished ? "自分の品を見る" : "使い方を見る"}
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
  const [opened, setOpened] = useState<string | null>(null);
  const offer = data.offers.find(({ id }) => id === session.shownOfferId) ?? null;
  const top = session.entries[session.index] ?? null;
  const detail = top && top.key === opened ? top.card : null;
  return (
    <div data-app>
      <header>
        <a data-brand href="/items">
          <SwapIcon />
          swap-item
        </a>
        <nav>
          <a href="/items/swipe" aria-current="page">
            スワイプ
          </a>
          <a href="/items/proposals">
            マッチ
            {session.unanswered ? (
              <span
                key={session.unanswered}
                data-unanswered
                aria-label={`あなたが決めるマッチ${session.unanswered}件`}
              >
                {session.unanswered}
              </span>
            ) : null}
          </a>
          <a href="/items">さがす</a>
          <a href="/items/mine">自分の品</a>
        </nav>
        {offer ? (
          <LikesSheet offer={offer} likes={session.likes} onRemove={session.unlike} />
        ) : null}
      </header>
      {offer ? (
        <main>
          {top ? <h1 data-hidden>スワイプで探す</h1> : null}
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
                    {session.unanswered
                      ? `あなたが決めるマッチが${session.unanswered}件あります。`
                      : "新しく出品された品は、ここに並びます。"}
                  </p>
                  {session.unanswered ? (
                    <a data-button="accent" href="/items/proposals">
                      マッチを見る
                    </a>
                  ) : null}
                  {session.hasPassed ? (
                    <Button
                      data-button="quiet"
                      disabled={session.loading}
                      onClick={session.startOver}
                    >
                      見送った品をもう一度見る
                    </Button>
                  ) : null}
                </section>
              )
            }
          />
          <OfferPicker
            offers={data.offers}
            offer={offer}
            onChange={(id) => {
              setShowHint(false);
              session.changeOffer(id);
            }}
          />
          {top ? <SidePanel card={top.card} /> : null}
        </main>
      ) : (
        <main data-single>
          <NoOffer unpublished={data.unpublished} />
        </main>
      )}
      <DetailSheet
        card={detail}
        onClose={() => setOpened(null)}
        onDecide={(decision) => opened && session.decide(opened, decision)}
      />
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
