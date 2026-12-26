import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import type { MatchesData, Offer } from "../../contract.ts";
import { buttonStyle } from "../../ui/button.ts";
import { Clauses } from "../../ui/clauses.tsx";
import { detailsOf, nameOf } from "../../ui/item.ts";
import { Link } from "../../ui/navigation.tsx";
import { Letter, Showcase } from "../../ui/picture.tsx";
import { EmptySeal, Seal } from "../../ui/seal.tsx";
import { stateOf } from "./model.ts";
import { WholeItemButton } from "./whole-item.tsx";
import { Between, Tile } from "./pair.tsx";
import type { Role } from "../../ui/travels.ts";
import { onwardFrom, outcomeOf, stillNoHandover } from "./words.ts";

type Scene = "quiet" | "arriving" | "answered";

const sealPlaces: Record<Role, string> = {
  receive: "absolute -bottom-7 -left-5 z-3 rotate-8",
  give: "absolute -right-5 -bottom-7 z-3 -rotate-12",
};
const calm = "motion-reduce:animate-appear";

function sealMotion(role: Role, accepted: boolean, scene: Scene) {
  if (scene === "quiet") {
    return "";
  }
  const stampedNow = scene === "answered" || !accepted ? "give" : "receive";
  if (role === stampedNow) {
    return `animate-stamp ${calm}`;
  }
  return scene === "answered" ? `animate-appear-late ${calm}` : "";
}

export function Result({
  offer,
  data,
  scene,
  justChanged,
}: {
  offer: Offer;
  data: MatchesData;
  scene: Scene;
  justChanged: boolean;
}) {
  const state = stateOf(offer);
  const accepted = state === "accepted";
  const { title, text } = outcomeOf(offer, data.offers);
  const { href, label } = onwardFrom(offer, data);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (justChanged) {
      heading.current?.focus({ preventScroll: true });
    }
  }, [justChanged]);

  const celebrating = accepted && scene !== "quiet";
  const seals: Record<Role, ReactNode> = {
    receive: accepted ? (
      <Seal
        label="済"
        className={`${sealPlaces.receive} ${sealMotion("receive", accepted, scene)}`}
      />
    ) : state === "waiting" ? (
      <EmptySeal
        className={`${sealPlaces.receive} ${scene === "answered" ? `animate-appear-late ${calm}` : ""}`}
      />
    ) : null,
    give:
      state === "closed" ? null : (
        <Seal label="済" className={`${sealPlaces.give} ${sealMotion("give", accepted, scene)}`} />
      ),
  };
  const side = (role: Role, words: string) => (
    <figure className="min-w-0">
      <Tile
        role={role}
        offer={offer}
        moving
        className={`rounded-track text-[min(2.5rem,64px)] ${accepted ? "border-4 border-card" : "shadow-photo"} ${state === "closed" ? "opacity-60" : ""}`}
      >
        {seals[role]}
      </Tile>
      <figcaption
        className={`-mx-8 mt-20 name-lines-3 font-display text-body leading-normal font-bold tiny:line-clamp-none ${scene === "answered" ? "animate-appear-late" : ""}`}
      >
        <small className={`block text-label ${accepted ? "" : "text-sub"}`}>{words}</small>
        {nameOf(offer[role])}
      </figcaption>
    </figure>
  );
  const about = detailsOf(offer.receive);
  const still = !offer.receive.video;

  return (
    <>
      <section
        data-surface
        className={`grid grid-cols-[minmax(0,1fr)] justify-items-center overflow-hidden rounded-card px-20 pt-38 pb-30 text-center wrap-anywhere ${accepted ? "bg-trade text-card" : "bg-card"} ${celebrating ? `animate-press ${calm}` : ""}`}
      >
        <div className="relative mb-28 grid grid-cols-[repeat(2,minmax(0,min(150px,38vw)))] gap-18">
          {side("receive", "受け取る")}
          {side("give", "渡す")}
          {accepted ? (
            <Seal
              label="成立"
              size="big"
              className={`absolute inset-x-0 top-[calc((min(150px,38vw)*1.25-100px)/2)] z-3 mx-auto -rotate-10 ${celebrating ? `animate-stamp-last ${calm}` : ""}`}
            />
          ) : (
            <Between
              live={false}
              className="absolute inset-x-0 top-[calc((min(150px,38vw)*1.25-40px)/2)] mx-auto size-40 text-[min(1.375rem,28px)] ring-4 ring-card"
            />
          )}
        </div>
        <div className={celebrating ? `animate-told ${calm}` : ""}>
          <h1 ref={heading} tabIndex={-1} className="text-page outline-none tablet:text-hero">
            {title}
          </h1>
          <p className={`mt-8 max-w-400 text-body text-balance ${accepted ? "" : "text-sub"}`}>
            <Clauses of={text} />
          </p>
        </div>
      </section>
      {accepted ? (
        <p className="mx-8 mt-14 mb-4 text-center text-note text-sub">
          <Clauses of={stillNoHandover} />
        </p>
      ) : null}
      <Link href={href} ready className={`mt-12 w-full ${buttonStyle("ink")}`}>
        {label}
      </Link>
      {state === "closed" ? null : (
        <article
          data-surface
          className={`relative mt-28 rounded-card bg-card p-8 wrap-anywhere ${still ? "grid grid-cols-[96px_minmax(0,1fr)] items-start tiny:block" : ""}`}
        >
          <div
            className={`grid overflow-hidden rounded-photo bg-well ${still ? "aspect-square text-[min(2rem,48px)]" : "aspect-4/3 max-h-[33svh] w-full text-[min(5rem,100px)] tablet:aspect-square tablet:max-h-[62svh]"}`}
          >
            <Showcase item={offer.receive} fit="cover" fallback={<Letter item={offer.receive} />} />
          </div>
          <div className={still ? "px-12 py-6" : "px-12 pt-14 pb-12"}>
            <div className="flex items-center justify-between">
              <small className="font-display text-label font-bold text-sub">受け取る</small>
              <WholeItemButton item={offer.receive} />
            </div>
            <h2 className={still ? "text-name" : "text-title"}>{nameOf(offer.receive)}</h2>
            {about ? <p className="mt-4 text-body whitespace-pre-line text-sub">{about}</p> : null}
          </div>
        </article>
      )}
    </>
  );
}
