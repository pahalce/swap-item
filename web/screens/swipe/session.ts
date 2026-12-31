import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import type { Deck, Item, LikedCard, SwipeData } from "../../contract.ts";
import { failureOf } from "../../request-error.ts";
import { announce } from "../../ui/announce.ts";
import { brief, nameOf } from "../../ui/item.ts";
import type { Decision } from "../../ui/motion.ts";
import { useNavigation } from "../../ui/navigation.tsx";
import { toaster } from "../../ui/toast.tsx";
import type { SwipeClient } from "./client.ts";
import { openDeck, reduce, stands } from "./session-state.ts";

export type Match = { card: Item; offerId: string; proposalId: string };

const refillBelow = 6;
const throwVisibleMs = 320;
const retryMs = 4000;
const shortName = (item: Item) => brief(nameOf(item), 20);

const nothingLeftToUndo = (error: unknown) => failureOf(error) === "unavailable";

type Going = Pick<ReturnType<typeof useNavigation>, "go" | "reload">;

function createNotices({ go, reload }: Going) {
  function explain(
    error: unknown,
    card: Item | null,
    unsent = {
      id: "offline",
      text: card ? "送れませんでした。このカードはもう一度出てきます" : "通信できませんでした",
    },
  ) {
    const failure = failureOf(error);
    if (failure === "signed_out") {
      toaster.error("ログインの有効期限が切れました", {
        id: "signed-out",
        duration: Infinity,
        action: { label: "ログイン", onAction: () => reload() },
      });
    } else if (failure === "no_offer") {
      toaster.error("この渡す品は、もう交換に出せません", {
        id: "no-offer",
        duration: Infinity,
        action: { label: "選び直す", onAction: () => location.assign("/items/swipe") },
      });
    } else if (failure === "unavailable") {
      toaster(
        card ? `「${shortName(card)}」は交換済みか、公開が終わっています` : "読み込めませんでした",
      );
    } else {
      toaster.error(unsent.text, { id: unsent.id });
    }
    return failure;
  }

  function remains(card: Item, proposalId: string) {
    toaster(`「${shortName(card)}」とのマッチは残っています`, {
      id: `remains-${proposalId}`,
      action: {
        label: "見る",
        onAction: () => go(`/items/proposals/${proposalId}`),
      },
    });
  }

  return { explain, remains };
}

const onlyForThisScreen = ["signed-out", "no-offer", "offline"];

type Outside = {
  onOfferChange: (offerId: string) => void;
  onMatchesChanged: () => void;
  onLeave: (offerId: string | null, sent: Promise<unknown>) => void;
};

export function useSwipeSession(data: SwipeData, client: SwipeClient, outside: Outside) {
  const { go, reload } = useNavigation();
  const { explain, remains } = useMemo(() => createNotices({ go, reload }), [go, reload]);
  const { onOfferChange, onMatchesChanged, onLeave } = outside;
  const [state, dispatch] = useReducer(reduce, openDeck(data.offerId, data.deck));
  const [matches, setMatches] = useState<ReadonlyArray<Match>>([]);
  const [picked, setPicked] = useState<string | null>(null);
  const latest = useRef(state);
  useLayoutEffect(() => {
    latest.current = state;
  }, [state]);
  const queue = useRef(new Map<string, Promise<unknown>>());
  const answers = useRef(0);
  const countAnswer = () => {
    answers.current++;
  };
  const inOrderPerCard = <T>(id: string, run: () => Promise<T>) => {
    const next = (queue.current.get(id) ?? Promise.resolve()).then(run, run);
    queue.current.set(id, next);
    void next.then(countAnswer, countAnswer);
    return next;
  };

  const choices = useRef(0);

  const decide = (key: string, decision: Decision) => {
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
      setTimeout(resolve, throwVisibleMs);
    });
    inOrderPerCard(card.id, () =>
      client.decide({ itemId: offerId, targetId: card.id, decision }),
    ).then(
      async (match) => {
        if (match) {
          onMatchesChanged();
        }
        dispatch({
          type: "settled",
          offerId,
          id: card.id,
          choice,
          delivered:
            decision === "like" || match
              ? { ...card, match: match && { ...match, answered: false }, ended: false }
              : "none",
        });
        if (decision === "pass") {
          if (match) {
            remains(card, match.proposalId);
          }
          return;
        }
        await flown;
        const listed = latest.current.likes.some(({ id }) => id === card.id);
        if (match && listed && stands(latest.current, key, choice)) {
          setMatches((all) => [...all, { card, offerId, proposalId: match.proposalId }]);
        }
      },
      (error: unknown) => {
        const standing = stands(latest.current, key, choice);
        const failure = standing ? explain(error, card) : failureOf(error);
        dispatch({
          type: "settled",
          offerId,
          id: card.id,
          choice,
          delivered: failure === "unavailable" ? "none" : "unchanged",
        });
        if (standing && failure !== "unavailable") {
          dispatch({ type: "returned", card, choice });
        }
      },
    );
  };

  const takeBack = (
    card: LikedCard,
    itemId: string,
    decision: Decision,
    choice: number,
    unsent?: { id: string; text: string },
  ) =>
    inOrderPerCard(card.id, () => client.undo({ itemId, targetId: card.id, decision })).then(
      (match) => {
        onMatchesChanged();
        const delivered = decision === "like" ? "none" : "unchanged";
        dispatch({
          type: "settled",
          offerId: itemId,
          id: card.id,
          choice,
          delivered: match ? { ...card, match: { ...match, answered: false } } : delivered,
        });
        if (match) {
          remains(card, match.proposalId);
        }
        return match === null;
      },
      (error: unknown) => {
        const nothingLeft = nothingLeftToUndo(error);
        if (!nothingLeft) {
          explain(error, null, unsent);
        }
        dispatch({
          type: "settled",
          offerId: itemId,
          id: card.id,
          choice,
          delivered: nothingLeft ? "none" : "unchanged",
        });
        return nothingLeft;
      },
    );

  const undo = (key: string) => {
    const { entries, index, offerId } = latest.current;
    const entry = entries[index - 1];
    if (entry?.key !== key || !entry.decision || !offerId) {
      return;
    }
    const { card, decision } = entry;
    const choice = ++choices.current;
    dispatch({ type: "undone", key, choice });
    setMatches((all) => all.filter((match) => match.card.id !== card.id));
    announce(`${nameOf(card)}に戻しました`);
    void takeBack({ ...card, match: null, ended: false }, offerId, decision, choice);
  };

  const unlike = (card: LikedCard) => {
    const { offerId } = latest.current;
    if (!offerId) {
      return;
    }
    const choice = ++choices.current;
    dispatch({ type: "unliked", id: card.id, choice });
    const unsent = {
      id: `not-removed-${card.id}`,
      text: `通信できず、「${shortName(card)}」を外せませんでした`,
    };
    void takeBack(card, offerId, "like", choice, unsent).then((removed) => {
      if (removed && latest.current.lastChoices[card.id] === choice) {
        announce(`${nameOf(card)}を「ほしい」から外しました`);
      }
    });
  };

  const deckNewerThanAnswers = async (offerId: string): Promise<Deck> => {
    const seen = answers.current;
    const deck = await client.deck(offerId);
    return seen === answers.current ? deck : deckNewerThanAnswers(offerId);
  };

  const asked = useRef(0);
  const deal = async (offerId: string, before?: () => Promise<void>) => {
    const ticket = ++asked.current;
    setPicked(offerId);
    try {
      await Promise.allSettled(queue.current.values());
      await before?.();
      const deck = await deckNewerThanAnswers(offerId);
      if (ticket === asked.current) {
        dispatch({ type: "dealt", offerId, deck });
        onOfferChange(offerId);
      }
    } catch (error) {
      if (ticket === asked.current) {
        explain(error, null);
      }
    } finally {
      if (ticket === asked.current) {
        setPicked(null);
      }
    }
  };
  const changeOffer = (offerId: string) => void deal(offerId);
  const startOver = () => {
    const { offerId } = latest.current;
    if (offerId) {
      void deal(offerId, () => client.reset());
    }
  };

  const askDeck = useCallback(
    (offerId: string, onAnswer: (deck: Deck) => void) => {
      let current = true;
      let retry: ReturnType<typeof setTimeout> | undefined;
      const ask = async () => {
        await Promise.allSettled(queue.current.values());
        try {
          const deck = await client.deck(offerId);
          if (current) {
            onAnswer(deck);
          }
        } catch (error) {
          if (current && explain(error, null) === "offline") {
            retry = setTimeout(() => void ask(), retryMs);
          }
        }
      };
      void ask();
      return () => {
        current = false;
        clearTimeout(retry);
      };
    },
    [client, explain],
  );

  const { hasMore, hasPassed, lastChoices, offerId } = state;
  const dealtCount = state.entries.length;
  const runningLow = hasMore && dealtCount - state.index < refillBelow;
  useEffect(
    () =>
      offerId && runningLow
        ? askDeck(offerId, (deck) => dispatch({ type: "refilled", offerId, deck }))
        : undefined,
    [askDeck, offerId, runningLow, dealtCount],
  );

  const passesUnknown = !hasMore && state.index === dealtCount && hasPassed === null;
  useEffect(
    () =>
      offerId && passesUnknown
        ? askDeck(offerId, (deck) =>
            dispatch({ type: "recounted", offerId, hasPassed: deck.hasPassed }),
          )
        : undefined,
    [askDeck, offerId, passesUnknown, lastChoices],
  );

  useEffect(() => {
    const sending = queue.current;
    const deals = asked;
    return () => {
      deals.current++;
      onlyForThisScreen.forEach((id) => toaster.dismiss(id));
      onLeave(latest.current.offerId, Promise.allSettled(sending.values()));
    };
  }, [onLeave]);

  const closeMatch = () => setMatches((all) => all.slice(1));
  return {
    ...state,
    match: matches[0] ?? null,
    unanswered: state.unansweredPairs.length,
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
