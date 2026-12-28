import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { Item, ItemData, OwnOffer, Relation } from "../../contract.ts";
import { failureOf } from "../../request-error.ts";
import { buttonStyle } from "../../ui/button.ts";
import { Clauses } from "../../ui/clauses.tsx";
import { ignoreUnless, useNoDoubleTap } from "../../ui/double-tap.ts";
import { useHydrated } from "../../ui/hydrated.ts";
import { ChevronIcon } from "../../ui/icons.tsx";
import { ItemSelect } from "../../ui/item-select.tsx";
import { nameOf } from "../../ui/item.ts";
import { Link, useNavigation } from "../../ui/navigation.tsx";
import { Thumbnail } from "../../ui/picture.tsx";
import { Problem as ProblemNote } from "../../ui/problem.tsx";
import { MatchDialog } from "../swipe/match-dialog.tsx";
import type { Match } from "../swipe/session.ts";
import { WantsYours } from "../swipe/wants-yours.tsx";
import { outlookOf } from "../swipe/words.ts";
import type { ItemClient } from "./client.ts";
import { noteOn, outcomeOf, outcomeWithoutOffer, problems } from "./words.ts";
import type { Problem } from "./words.ts";

function OfferPicker({
  offers,
  offer,
  onChange,
}: {
  offers: ReadonlyArray<OwnOffer>;
  offer: OwnOffer;
  onChange: (id: string) => void;
}) {
  const row = "flex w-full min-w-0 items-center gap-12 text-left";
  const content = (
    <>
      <span className="size-48 flex-none overflow-hidden rounded-tile bg-well">
        <Thumbnail item={offer} />
      </span>
      <span className="min-w-0 flex-1 font-display font-bold">
        <small className="block text-label text-sub">渡す品</small>
        <span className="name-lines-2">{nameOf(offer)}</span>
      </span>
    </>
  );
  return offers.length === 1 ? (
    <div className={row}>{content}</div>
  ) : (
    <ItemSelect
      items={offers}
      selected={offer}
      label="渡す品"
      noteOn={({ standing }) => noteOn(standing)}
      className={`${row} transition-transform pressed:scale-985`}
      onChange={onChange}
    >
      {content}
      <ChevronIcon className="text-[1.25rem] text-sub" />
    </ItemSelect>
  );
}

function problemIn(now: ItemData, offerId: string): Problem | null {
  const relation = now.opened?.relation;
  if (relation?.kind === "nothing_to_give") {
    return "offer_gone";
  }
  if (relation?.kind !== "dealable") {
    return null;
  }
  const offer = relation.offers.find(({ id }) => id === offerId);
  if (!offer) {
    return "offer_gone";
  }
  return offer.standing.stage === "open" ? "unsent" : null;
}

export function Deal({
  item,
  relation,
  client,
  onAnswer,
}: {
  item: Item;
  relation: Exclude<Relation, { kind: "mine" }>;
  client: ItemClient;
  onAnswer: (now: ItemData | null) => void;
}) {
  const { reload } = useNavigation();
  const hydrated = useHydrated();
  const [picked, setPicked] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [match, setMatch] = useState<Match | null>(null);
  const [answers, setAnswers] = useState(0);
  const meantForThisAnswer = useNoDoubleTap(answers ? String(answers) : null);
  const outcomeTitle = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (answers && !match) {
      outcomeTitle.current?.focus();
    }
  }, [answers, match]);

  const offers = relation.kind === "dealable" ? relation.offers : null;
  const offer = offers && (offers.find(({ id }) => id === picked) ?? offers[0]);
  const standing = offer?.standing;

  const like = async (offerId: string) => {
    if (sending) {
      return;
    }
    setPicked(offerId);
    setSending(true);
    setProblem(null);
    const sent = await client.like(offerId, item.id).catch(failureOf);
    const now = await client.load(item.id).catch(failureOf);
    setSending(false);
    setAnswers((count) => count + 1);
    if (typeof now === "string") {
      onAnswer(null);
      setProblem(now === "signed_out" ? "signed_out" : "unconfirmed");
    } else {
      onAnswer(now);
      setProblem(problemIn(now, offerId));
    }
    if (sent && typeof sent === "object") {
      setMatch({ card: item, offerId, ...sent });
    }
  };

  const outcome =
    relation.kind === "dealable"
      ? standing && standing.stage !== "open"
        ? outcomeOf(standing)
        : null
      : outcomeWithoutOffer(relation);
  let action: ReactNode = null;
  if (outcome) {
    const { title, text, next } = outcome;
    action = (
      <>
        <h2 ref={outcomeTitle} tabIndex={-1} className="text-name outline-none">
          {title}
        </h2>
        <p className="mt-2 text-body text-sub">
          <Clauses of={text} />
        </p>
        <Link href={next.href} className={`mt-12 w-full ${buttonStyle(next.look)}`}>
          {next.label}
        </Link>
      </>
    );
  } else if (problem === "signed_out") {
    action = (
      <button type="button" onClick={reload} className={`w-full ${buttonStyle("ink")}`}>
        ログイン
      </button>
    );
  } else if (offer && standing?.stage === "open") {
    action = (
      <>
        {problem ? null : (
          <>
            <WantsYours card={standing} className="mb-2" />
            <p className="text-note text-sub">
              <Clauses of={outlookOf(standing)} />
            </p>
          </>
        )}
        <button
          type="button"
          aria-disabled={sending}
          onClick={() => void like(offer.id)}
          className={`mt-10 w-full ${buttonStyle("trade")}`}
        >
          {sending ? "送っています" : "ほしい"}
        </button>
        <noscript>
          <p className="mt-10 text-note">「ほしい」に入れるには、JavaScriptが必要です。</p>
        </noscript>
      </>
    );
  }
  return (
    <section
      aria-label="この品との交換"
      data-surface
      onClickCapture={ignoreUnless(meantForThisAnswer)}
      className="sticky bottom-[calc(10px+env(safe-area-inset-bottom,0px))] mx-auto mt-12 max-w-520 rounded-card bg-card px-22 py-18 wrap-anywhere shadow-float [@media(max-height:35rem)]:static tiny:static"
    >
      <div inert={!hydrated} className="transition-opacity inert:opacity-60">
        {offers && offer ? (
          <div className="mb-12">
            <OfferPicker
              offers={offers}
              offer={offer}
              onChange={(id) => {
                setPicked(id);
                setProblem(null);
              }}
            />
          </div>
        ) : null}
        <ProblemNote text={problem ? problems[problem] : ""} className="mb-10" />
        {action}
      </div>
      <MatchDialog match={match} offers={offers ?? []} onClose={() => setMatch(null)} />
    </section>
  );
}
