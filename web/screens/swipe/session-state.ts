import type { DealtCard, Deck, LikedCard } from "../../contract.ts";
import type { Decision } from "../../ui/motion.ts";
import { toDecide } from "./words.ts";

type Entry = { key: string; card: DealtCard; decision: Decision | null; choice: number };
export type State = {
  offerId: string | null;
  deal: number;
  entries: ReadonlyArray<Entry>;
  index: number;
  hasMore: boolean;
  hasPassed: boolean | null;
  likes: ReadonlyArray<LikedCard>;
  delivered: ReadonlyArray<LikedCard>;
  unansweredPairs: Deck["unansweredPairs"];
  lastChoices: Readonly<Record<string, number>>;
};
type Settled = {
  offerId: string;
  id: string;
  choice: number;
  delivered: LikedCard | "none" | "unchanged";
};
type Action =
  | { type: "dealt"; offerId: string; deck: Deck }
  | { type: "refilled"; offerId: string; deck: Deck }
  | { type: "recounted"; offerId: string; hasPassed: boolean }
  | { type: "decided"; key: string; decision: Decision; choice: number }
  | { type: "undone"; key: string; choice: number }
  | { type: "returned"; card: DealtCard; choice: number }
  | { type: "unliked"; id: string; choice: number }
  | ({ type: "settled" } & Settled);

const visibleCards = 3;

const fresh = (cards: ReadonlyArray<DealtCard>, deal: number): Array<Entry> =>
  cards.map((card) => ({ key: `${card.id}@${deal}`, card, decision: null, choice: 0 }));

export function openDeck(offerId: string | null, deck: Deck | null, deal = 0): State {
  const likes = deck?.likes ?? [];
  return {
    offerId,
    deal,
    entries: fresh(deck?.cards ?? [], deal),
    index: 0,
    hasMore: deck?.hasMore ?? false,
    hasPassed: deck?.hasPassed ?? null,
    likes,
    delivered: likes,
    unansweredPairs: deck?.unansweredPairs ?? [],
    lastChoices: {},
  };
}

function withCard(cards: ReadonlyArray<LikedCard>, card: LikedCard) {
  const at = cards.findIndex(({ id }) => id === card.id);
  return at < 0 ? [card, ...cards] : cards.with(at, card);
}
const without = (cards: ReadonlyArray<LikedCard>, id: string) =>
  cards.filter((card) => card.id !== id);

function deliver(state: State, { offerId, id, delivered: answer }: Settled): State {
  if (answer === "unchanged") {
    return state;
  }
  const others = state.unansweredPairs.filter(
    ({ itemId, targetId }) => itemId !== offerId || targetId !== id,
  );
  const unansweredPairs =
    answer !== "none" && toDecide(answer) ? [...others, { itemId: offerId, targetId: id }] : others;
  if (offerId !== state.offerId) {
    return { ...state, unansweredPairs };
  }
  const delivered =
    answer === "none" ? without(state.delivered, id) : withCard(state.delivered, answer);
  return { ...state, unansweredPairs, delivered };
}

function settle(before: State, settled: Settled): State {
  const state = deliver(before, settled);
  const { id, choice } = settled;
  if (state.lastChoices[id] !== choice) {
    return state;
  }
  const card = state.delivered.find((like) => like.id === id);
  return {
    ...state,
    likes: card ? withCard(state.likes, card) : without(state.likes, id),
  };
}

export function reduce(state: State, action: Action): State {
  switch (action.type) {
    case "dealt":
      return openDeck(action.offerId, action.deck, state.deal + 1);
    case "refilled": {
      if (action.offerId !== state.offerId) {
        return state;
      }
      const known = new Set(state.entries.map(({ card }) => card.id));
      const added = action.deck.cards.filter(({ id }) => !known.has(id));
      return {
        ...state,
        entries: [...state.entries, ...fresh(added, state.deal)],
        hasMore: action.deck.hasMore,
      };
    }
    case "recounted":
      return action.offerId === state.offerId ? { ...state, hasPassed: action.hasPassed } : state;
    case "decided": {
      const entry = state.entries[state.index];
      if (entry?.key !== action.key) {
        return state;
      }
      const others = without(state.likes, entry.card.id);
      return {
        ...state,
        entries: state.entries.with(state.index, {
          ...entry,
          decision: action.decision,
          choice: action.choice,
        }),
        index: state.index + 1,
        hasPassed: null,
        likes:
          action.decision === "like"
            ? [{ ...entry.card, match: null, ended: false }, ...others]
            : others,
        lastChoices: { ...state.lastChoices, [entry.card.id]: action.choice },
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
          .with(state.index - 1, { ...entry, decision: null, choice: action.choice })
          .filter(({ card }, at) => at < state.index || card.id !== entry.card.id),
        index: state.index - 1,
        likes: without(state.likes, entry.card.id),
        lastChoices: { ...state.lastChoices, [entry.card.id]: action.choice },
      };
    }
    case "returned": {
      const at = Math.min(state.entries.length, state.index + visibleCards);
      return {
        ...state,
        entries: state.entries.toSpliced(at, 0, {
          key: `${action.card.id}:${action.choice}`,
          card: action.card,
          decision: null,
          choice: 0,
        }),
      };
    }
    case "unliked":
      return {
        ...state,
        hasPassed: null,
        likes: without(state.likes, action.id),
        lastChoices: { ...state.lastChoices, [action.id]: action.choice },
      };
    case "settled":
      return settle(state, action);
  }
}

export const stands = (state: State, key: string, choice: number) =>
  state.entries.some((entry) => entry.key === key && entry.choice === choice);
