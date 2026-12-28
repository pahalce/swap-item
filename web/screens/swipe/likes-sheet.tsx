import { useState } from "react";
import type { Item, LikedCard } from "../../contract.ts";
import { buttonStyle } from "../../ui/button.ts";
import { ignoreUnless, useNoDoubleTap } from "../../ui/double-tap.ts";
import { nameOf } from "../../ui/item.ts";
import { Link } from "../../ui/navigation.tsx";
import { Thumbnail } from "../../ui/picture.tsx";
import { Sheet, SheetDescription } from "../../ui/sheet.tsx";
import { statusOf, toDecide } from "./words.ts";

export function LikesSheet({
  offer,
  likes,
  onRemove,
}: {
  offer: Item;
  likes: ReadonlyArray<LikedCard>;
  onRemove: (card: LikedCard) => void;
}) {
  const [open, setOpen] = useState(false);
  const meantForThisList = useNoDoubleTap(likes.map(({ id }) => id).join());
  return (
    <Sheet
      title="ほしい品"
      open={open}
      onOpenChange={setOpen}
      trigger={{
        label: `ほしい ${likes.length}件`,
        className:
          "flex min-h-44 items-center gap-7 pl-10 font-display text-body font-bold whitespace-nowrap transition-transform pressed:scale-96",
        children: (
          <>
            ほしい
            <span
              key={likes.length}
              className={`grid min-h-[max(26px,1.4em)] min-w-[max(26px,1.4em)] place-items-center rounded-full px-8 text-note leading-none tabular-nums transition-transform duration-260 motion-safe:starting:[scale:1.3] ${likes.length ? "bg-ink text-card" : "bg-well text-sub"}`}
            >
              {likes.length}
            </span>
          </>
        ),
      }}
    >
      <p className="mb-10 flex gap-10 text-body whitespace-nowrap text-sub">
        渡す品
        <span className="min-w-0 truncate font-display font-bold text-ink">{nameOf(offer)}</span>
      </p>
      <div onClickCapture={ignoreUnless(meantForThisList)}>
        <SheetDescription className="mt-6 text-sub">
          {likes.length ? (
            <>
              相手もあなたの品をほしい時に
              <Link href="/items/proposals" className="text-ink underline underline-offset-4">
                マッチ
              </Link>
              します。
            </>
          ) : (
            "「ほしい」を選んだ品が、ここに並びます。"
          )}
        </SheetDescription>
        <ul className="mt-18 grid gap-14">
          {likes.map((card) => (
            <li key={card.id} className="flex flex-wrap items-center gap-13">
              <span className="size-58 flex-none overflow-hidden rounded-tile bg-well text-[min(1.25rem,34px)]">
                <Thumbnail item={card} />
              </span>
              <span className="grid min-w-0 flex-[1_1_6rem]">
                <span className="truncate font-display font-bold tiny:whitespace-normal">
                  {nameOf(card)}
                </span>
                <small className={`text-label ${toDecide(card) ? "text-trade" : "text-sub"}`}>
                  {statusOf(card)}
                </small>
              </span>
              {card.match ? (
                <Link
                  href={`/items/proposals/${card.match.proposalId}`}
                  className={buttonStyle(toDecide(card) ? "trade" : "quiet", "small")}
                  aria-label={`${nameOf(card)}とのマッチを見る`}
                >
                  見る
                </Link>
              ) : (
                <button
                  type="button"
                  className={buttonStyle("quiet", "small")}
                  aria-label={`${nameOf(card)}を「ほしい」から外す`}
                  onClick={() => onRemove(card)}
                >
                  外す
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>
    </Sheet>
  );
}
