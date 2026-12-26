import { announce } from "@ui-sdk/core";
import { createToaster } from "@ui-sdk/react/toast";
import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import { nameOf, RequestError } from "./client.ts";
import type { Card, Client, DealtCard, Deck, LikedCard, PageData } from "./client.ts";
import type { Decision } from "./motion.ts";

// `choice` tells apart two decisions on one card, so that a late answer to an undone one
// changes nothing.
type Entry = { key: string; card: DealtCard; decision: Decision | null; choice: number };
export type Match = { card: DealtCard; proposalId: string };
type State = {
  offerId: string | null;
  // The whole session in order. `index` is the card on top; earlier ones are decided.
  entries: ReadonlyArray<Entry>;
  index: number;
  hasMore: boolean;
  hasPassed: boolean;
  likes: ReadonlyArray<LikedCard>;
};
type Action =
  | { type: "dealt"; offerId: string; deck: Deck }
  | { type: "refilled"; offerId: string; deck: Deck }
  | { type: "decided"; key: string; decision: Decision; choice: number }
  | { type: "undone"; key: string }
  | { type: "returned"; card: DealtCard }
  | { type: "unliked"; id: string }
  | { type: "reliked"; card: LikedCard }
  | { type: "matched"; id: string; proposalId: string };

const fresh = (cards: ReadonlyArray<DealtCard>): Array<Entry> =>
  cards.map((card) => ({ key: card.id, card, decision: null, choice: 0 }));

function reduce(state: State, action: Action): State {
  switch (action.type) {
    case "dealt":
      return {
        offerId: action.offerId,
        entries: fresh(action.deck.cards),
        index: 0,
        hasMore: action.deck.hasMore,
        hasPassed: action.deck.hasPassed,
        likes: action.deck.likes,
      };
    case "refilled": {
      if (action.offerId !== state.offerId) {
        return state;
      }
      // Choices still on their way to the server come back as undecided; skip those.
      const known = new Set(state.entries.map(({ card }) => card.id));
      const added = action.deck.cards.filter(({ id }) => !known.has(id));
      return {
        ...state,
        entries: [...state.entries, ...fresh(added)],
        hasMore: action.deck.hasMore,
        hasPassed: action.deck.hasPassed,
      };
    }
    case "decided": {
      const entry = state.entries[state.index];
      if (entry?.key !== action.key) {
        return state;
      }
      const others = state.likes.filter(({ id }) => id !== entry.card.id);
      return {
        ...state,
        entries: state.entries.with(state.index, {
          ...entry,
          decision: action.decision,
          choice: action.choice,
        }),
        index: state.index + 1,
        likes:
          action.decision === "like"
            ? [{ ...entry.card, proposalId: null, ended: false }, ...others]
            : others,
      };
    }
    case "undone": {
      const entry = state.entries[state.index - 1];
      if (entry?.key !== action.key) {
        return state;
      }
      return {
        ...state,
        entries: state.entries
          .with(state.index - 1, { ...entry, decision: null, choice: 0 })
          // The card may also be waiting further down because it could not be sent.
          .filter(({ card }, at) => at < state.index || card.id !== entry.card.id),
        index: state.index - 1,
        likes: state.likes.filter(({ id }) => id !== entry.card.id),
      };
    }
    // The choice did not reach the server: ask again, behind the cards that can be seen
    // at this moment, so that none of them changes under the finger.
    case "returned": {
      const at = Math.min(state.entries.length, state.index + 3);
      return {
        ...state,
        entries: state.entries.toSpliced(at, 0, {
          key: `${action.card.id}:${state.entries.length}`,
          card: action.card,
          decision: null,
          choice: 0,
        }),
        likes: state.likes.filter(({ id }) => id !== action.card.id),
      };
    }
    case "unliked":
      return { ...state, likes: state.likes.filter(({ id }) => id !== action.id) };
    case "matched":
      return {
        ...state,
        likes: state.likes.map((card) =>
          card.id === action.id ? { ...card, proposalId: action.proposalId } : card,
        ),
      };
    case "reliked":
      return state.likes.some(({ id }) => id === action.card.id)
        ? state
        : { ...state, likes: [action.card, ...state.likes] };
  }
}

const refillBelow = 6;
// The thrown card leaves first, then the match answers it.
const flightMs = 320;
const retryMs = 4000;
export const toaster = createToaster();

// A long name must not push the reason out of a short message.
const brief = (name: string) => (name.length > 20 ? `${name.slice(0, 20)}…` : name);

function explain(error: unknown, card: Card | null) {
  const failure = error instanceof RequestError ? error.failure : "offline";
  if (failure === "signed_out") {
    toaster.error("ログインの有効期限が切れました", {
      id: "signed-out",
      duration: Infinity,
      action: { label: "ログイン", onAction: () => location.reload() },
    });
  } else if (failure === "no_offer") {
    toaster.error("この渡す品は、もう交換に出せません", {
      id: "no-offer",
      duration: Infinity,
      action: { label: "選び直す", onAction: () => location.assign("/items/swipe") },
    });
  } else if (failure === "unavailable") {
    toaster(
      card
        ? `「${brief(nameOf(card))}」は交換済みか、公開が終わっています`
        : "読み込めませんでした",
    );
  } else {
    toaster.error(
      card ? "送れませんでした。このカードはもう一度出てきます" : "通信できませんでした",
      {
        id: "offline",
      },
    );
  }
  return failure;
}

function remains(card: Card, proposalId: string) {
  toaster(`「${brief(nameOf(card))}」とのマッチは残っています`, {
    action: {
      label: "見る",
      onAction: () => location.assign(`/items/proposals/${proposalId}`),
    },
  });
}

export function useSwipeSession(data: PageData, client: Client) {
  const [state, dispatch] = useReducer(reduce, {
    offerId: data.offerId,
    entries: fresh(data.deck?.cards ?? []),
    index: 0,
    hasMore: data.deck?.hasMore ?? false,
    hasPassed: data.deck?.hasPassed ?? false,
    likes: data.deck?.likes ?? [],
  });
  const [matches, setMatches] = useState<ReadonlyArray<Match>>([]);
  const [made, setMade] = useState<ReadonlySet<string>>(new Set());
  // The item a new deck is on its way for.
  const [picked, setPicked] = useState<string | null>(null);
  const latest = useRef(state);
  useLayoutEffect(() => {
    latest.current = state;
  }, [state]);
  // Requests about one card run in order, so an undo never overtakes its choice.
  const queue = useRef(new Map<string, Promise<unknown>>());
  const inOrder = useCallback(<T>(id: string, run: () => Promise<T>) => {
    const next = (queue.current.get(id) ?? Promise.resolve()).then(run, run);
    queue.current.set(id, next);
    return next;
  }, []);

  const choices = useRef(0);
  const stands = (key: string, choice: number) =>
    latest.current.entries.some((entry) => entry.key === key && entry.choice === choice);

  const decide = useCallback(
    (key: string, decision: Decision) => {
      const { entries, index, offerId } = latest.current;
      const entry = entries[index];
      if (entry?.key !== key || !offerId) {
        return;
      }
      const choice = ++choices.current;
      dispatch({ type: "decided", key, decision, choice });
      const { card } = entry;
      const next = entries[index + 1];
      announce(
        `${nameOf(card)}を${decision === "like" ? "「ほしい」に入れました" : "見送りました"}。${next ? `次は${nameOf(next.card)}` : "これで最後です"}`,
      );
      const flown = new Promise((resolve) => {
        setTimeout(resolve, flightMs);
      });
      inOrder(card.id, () => client.decide({ itemId: offerId, targetId: card.id, decision })).then(
        async (match) => {
          await flown;
          const listed = latest.current.likes.some(({ id }) => id === card.id);
          if (match && listed && stands(key, choice)) {
            dispatch({ type: "matched", id: card.id, proposalId: match.proposalId });
            setMatches((all) => [...all, { card, proposalId: match.proposalId }]);
            if (!card.wanted) {
              setMade((all) => new Set(all).add(card.id));
            }
          }
        },
        (error: unknown) => {
          if (!stands(key, choice)) {
            return;
          }
          if (explain(error, card) === "unavailable") {
            dispatch({ type: "unliked", id: card.id });
          } else {
            dispatch({ type: "returned", card });
          }
        },
      );
    },
    [client, inOrder],
  );

  const undo = useCallback(
    (key: string) => {
      const { entries, index, offerId } = latest.current;
      const entry = entries[index - 1];
      if (entry?.key !== key || !entry.decision || !offerId) {
        return;
      }
      const { card, decision } = entry;
      dispatch({ type: "undone", key });
      setMatches((all) => all.filter((match) => match.card.id !== card.id));
      setMade((all) => new Set([...all].filter((id) => id !== card.id)));
      announce(`${nameOf(card)}に戻しました`);
      inOrder(card.id, () => client.undo({ itemId: offerId, targetId: card.id, decision })).then(
        (match) => {
          if (!match) {
            return;
          }
          remains(card, match.proposalId);
          if (!card.wanted) {
            dispatch({
              type: "reliked",
              card: { ...card, proposalId: match.proposalId, ended: false },
            });
            setMade((all) => new Set(all).add(card.id));
          }
        },
        (error: unknown) => {
          // A choice that never arrived has nothing to undo.
          if (!(error instanceof RequestError) || error.failure !== "unavailable") {
            explain(error, null);
            // The server still has it, so it must not look removed.
            if (decision === "like") {
              dispatch({ type: "reliked", card: { ...card, proposalId: null, ended: false } });
            }
          }
        },
      );
    },
    [client, inOrder],
  );

  const unlike = useCallback(
    (card: LikedCard) => {
      const { offerId } = latest.current;
      if (!offerId) {
        return;
      }
      dispatch({ type: "unliked", id: card.id });
      setMade((all) => new Set([...all].filter((id) => id !== card.id)));
      inOrder(card.id, () =>
        client.undo({ itemId: offerId, targetId: card.id, decision: "like" }),
      ).then(
        (match) => {
          if (match) {
            remains(card, match.proposalId);
            dispatch({ type: "reliked", card: { ...card, proposalId: match.proposalId } });
          }
        },
        (error: unknown) => {
          if (!(error instanceof RequestError) || error.failure !== "unavailable") {
            explain(error, null);
            dispatch({ type: "reliked", card });
          }
        },
      );
    },
    [client, inOrder],
  );

  // Only the last deck asked for is shown.
  const asked = useRef(0);
  const deal = useCallback(
    async (offerId: string, before?: () => Promise<void>) => {
      const ticket = ++asked.current;
      setPicked(offerId);
      try {
        await Promise.allSettled(queue.current.values());
        await before?.();
        const deck = await client.deck(offerId);
        if (ticket === asked.current) {
          dispatch({ type: "dealt", offerId, deck });
          history.replaceState(null, "", "?" + new URLSearchParams({ item: offerId }));
        }
      } catch (error) {
        explain(error, null);
      } finally {
        if (ticket === asked.current) {
          setPicked(null);
        }
      }
    },
    [client],
  );
  const changeOffer = useCallback((offerId: string) => void deal(offerId), [deal]);
  const startOver = useCallback(() => {
    const { offerId } = latest.current;
    if (offerId) {
      void deal(offerId, () => client.reset());
    }
  }, [client, deal]);

  const { hasMore, offerId } = state;
  const runningLow = hasMore && state.entries.length - state.index < refillBelow;
  useEffect(() => {
    if (!offerId || !runningLow) {
      return;
    }
    let current = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const refill = async () => {
      // Choices still on their way would come back as undecided.
      await Promise.allSettled(queue.current.values());
      try {
        const deck = await client.deck(offerId);
        if (current) {
          dispatch({ type: "refilled", offerId, deck });
        }
      } catch (error) {
        if (current && explain(error, null) === "offline") {
          retry = setTimeout(() => void refill(), retryMs);
        }
      }
    };
    void refill();
    return () => {
      current = false;
      clearTimeout(retry);
    };
    // The length changes when a batch arrives, which asks again if it was not enough.
  }, [client, offerId, runningLow, state.entries.length]);

  const closeMatch = useCallback(() => setMatches((all) => all.slice(1)), []);
  return {
    ...state,
    hasPassed: state.hasPassed || state.entries.some(({ decision }) => decision === "pass"),
    match: matches[0] ?? null,
    unanswered: data.unanswered + made.size,
    shownOfferId: picked ?? state.offerId,
    loading: picked !== null,
    decide,
    undo,
    unlike,
    changeOffer,
    startOver,
    closeMatch,
  };
}
