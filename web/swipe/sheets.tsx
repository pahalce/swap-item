import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import {
  Drawer,
  DrawerBackdrop,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
  DrawerTrigger,
} from "@ui-sdk/react/drawer";
import type { ReactNode } from "react";
import { useState, useSyncExternalStore } from "react";
import { nameOf } from "./client.ts";
import type { Card, DealtCard, LikedCard } from "./client.ts";
import { Reasons } from "./deck.tsx";
import { PassIcon, SwapIcon } from "./icons.tsx";
import { Media } from "./media.tsx";
import type { Decision } from "./motion.ts";
import type { Match } from "./session.ts";
import { outlookOf, statusOf } from "./words.ts";

// Sheets rise from the thumb on a phone and stand beside the deck on a wide screen.
const wide = "(min-width: 960px)";
function useSheetSide() {
  const isWide = useSyncExternalStore(
    (changed) => {
      const query = matchMedia(wide);
      query.addEventListener("change", changed);
      return () => query.removeEventListener("change", changed);
    },
    () => matchMedia(wide).matches,
  );
  return isWide ? "right" : "bottom";
}

// Keeps the last value on screen while its sheet animates out.
function useLast<T>(value: T | null) {
  const [last, setLast] = useState(value);
  if (value && value !== last) {
    setLast(value);
  }
  return value ?? last;
}

export function Tags({ card }: { card: Card }) {
  return (
    <ul data-tags aria-label="タグ">
      {card.tags.map((tag) => (
        <li key={tag}>{tag}</li>
      ))}
    </ul>
  );
}

function SheetHead({ children }: { children?: ReactNode }) {
  return (
    <div data-head>
      <div data-grip aria-hidden="true" />
      {children}
      <DrawerClose data-close aria-label="閉じる">
        <PassIcon />
      </DrawerClose>
    </div>
  );
}

// The card crops the photo; here it is whole.
function Whole({ card }: { card: Card }) {
  const [broken, setBroken] = useState(false);
  if (broken) {
    return null;
  }
  if (card.video) {
    return (
      <video
        data-drawer-no-drag
        data-whole
        src={card.video + "#t=0.001"}
        controls
        playsInline
        preload="metadata"
        aria-label={`${nameOf(card)}の動画`}
        onError={() => setBroken(true)}
      />
    );
  }
  return card.photo ? (
    <img
      data-whole
      src={card.photo}
      alt=""
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
    />
  ) : null;
}

export function DetailSheet({
  card,
  onClose,
  onDecide,
}: {
  card: DealtCard | null;
  onClose: () => void;
  onDecide: (decision: Decision) => void;
}) {
  const shown = useLast(card);
  const side = useSheetSide();
  return (
    <Drawer side={side} open={card !== null} onOpenChange={(open) => !open && onClose()}>
      <DrawerBackdrop />
      <DrawerContent initialFocus="content">
        <SheetHead>{shown ? <DrawerTitle>{nameOf(shown)}</DrawerTitle> : null}</SheetHead>
        {shown ? (
          <div data-scroll data-drawer-no-drag={side === "right" ? "" : undefined}>
            <Whole key={shown.id} card={shown} />
            <Reasons card={shown} />
            <DrawerDescription>
              {(shown.title && shown.description) || "説明はまだありません。"}
            </DrawerDescription>
            <Tags card={shown} />
            <p data-outlook>{outlookOf(shown)}</p>
          </div>
        ) : null}
        <div data-answers>
          <button type="button" data-button="quiet" onClick={() => onDecide("pass")}>
            見送る
          </button>
          <button type="button" data-button="accent" onClick={() => onDecide("like")}>
            ほしい
          </button>
        </div>
      </DrawerContent>
    </Drawer>
  );
}

export function LikesSheet({
  offer,
  likes,
  onRemove,
}: {
  offer: Card;
  likes: ReadonlyArray<LikedCard>;
  onRemove: (card: LikedCard) => void;
}) {
  const side = useSheetSide();
  return (
    <Drawer side={side}>
      <DrawerTrigger data-likes aria-label={`ほしい ${likes.length}件`}>
        ほしい
        <span key={likes.length} data-count data-some={likes.length > 0 || undefined}>
          {likes.length}
        </span>
      </DrawerTrigger>
      <DrawerBackdrop />
      <DrawerContent initialFocus="content">
        <SheetHead>
          <DrawerTitle>ほしい品</DrawerTitle>
        </SheetHead>
        <div data-scroll data-drawer-no-drag={side === "right" ? "" : undefined}>
          <p data-for>
            渡す品<span data-title>{nameOf(offer)}</span>
          </p>
          <DrawerDescription>
            {likes.length ? (
              <>
                相手もあなたの品をほしい時に
                <a href="/items/proposals">マッチ</a>します。
              </>
            ) : (
              "「ほしい」を選んだ品が、ここに並びます。"
            )}
          </DrawerDescription>
          <ul data-list>
            {likes.map((card) => {
              const link = statusOf(card);
              return (
                <li key={card.id}>
                  <span data-thumb>
                    <Media item={card} />
                  </span>
                  <span data-entry>
                    <span data-title>{nameOf(card)}</span>
                    <small data-linked={link && (card.proposalId || !card.ended) ? "" : undefined}>
                      {link ?? "相手の「ほしい」を待っています"}
                    </small>
                  </span>
                  {card.proposalId ? (
                    <a
                      data-button="accent"
                      href={`/items/proposals/${card.proposalId}`}
                      aria-label={`${nameOf(card)}とのマッチを見る`}
                    >
                      見る
                    </a>
                  ) : (
                    <button
                      type="button"
                      data-button="quiet"
                      aria-label={`${nameOf(card)}を「ほしい」から外す`}
                      onClick={() => onRemove(card)}
                    >
                      外す
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </DrawerContent>
    </Drawer>
  );
}

const travels = (role: "receive" | "give", { proposalId }: Match) => ({
  viewTransitionName: `${role}-${proposalId}`,
  viewTransitionClass: "item",
});

export function MatchDialog({
  match,
  offer,
  onClose,
}: {
  match: Match | null;
  offer: Card | null;
  onClose: () => void;
}) {
  const shown = useLast(match);
  if (!shown || !offer) {
    return null;
  }
  return (
    <Dialog
      open={match !== null}
      // The next swipe can land here just as this opens.
      closeOnOutsidePress={false}
      onOpenChange={(open) => !open && onClose()}
    >
      <DialogBackdrop />
      <DialogContent initialFocus="content">
        {/* The two items trade places: mine leaves from my side, theirs arrives from
            the side their card was thrown to. */}
        <div data-swap>
          <figure data-side-of="theirs">
            <span data-tile="theirs" style={travels("receive", shown)}>
              <Media item={shown.card} />
            </span>
            <figcaption>
              <small>受け取る</small>
              {nameOf(shown.card)}
            </figcaption>
          </figure>
          <span data-badge aria-hidden="true">
            <SwapIcon />
          </span>
          <figure data-side-of="mine">
            <span data-tile="mine">
              <Media item={offer} />
            </span>
            <figcaption>
              <small>渡す</small>
              {nameOf(offer)}
            </figcaption>
          </figure>
        </div>
        <div data-words>
          <DialogTitle>マッチしました</DialogTitle>
          <DialogDescription>
            お互いに「ほしい」品です。
            <br />
            じっくり見て、交換するか決めましょう。
          </DialogDescription>
        </div>
        <a data-button="paper" href={`/items/proposals/${shown.proposalId}`}>
          交換するか決める
        </a>
        <DialogClose data-button="bare">あとで決める</DialogClose>
      </DialogContent>
    </Dialog>
  );
}
