import {
  assert,
  commands,
  constant,
  constantFrom,
  integer,
  modelRun,
  nat,
  property,
} from "fast-check";
import type { Command } from "fast-check";
import { describe, expect, it } from "vite-plus/test";
import type { DealtCard } from "./client.ts";
import type { Decision } from "./motion.ts";
import { fresh, reduce, stands } from "./session-state.ts";
import type { State } from "./session-state.ts";

type Request = { key: string; choice: number; card: DealtCard };
type Screen = { state: State; choices: number; refills: number; unanswered: Array<Request> };
type Expected = {
  waiting: Set<string>;
  liked: Set<string>;
  decided: Array<string>;
  sending: Array<{ id: string; undone: boolean }>;
};
type Operation = Command<Expected, Screen>;

const card = (id: string): DealtCard => ({
  id,
  title: id,
  description: null,
  tags: [],
  photo: null,
  video: null,
  wantsYours: false,
  wanted: false,
});
const cardsOf = (count: number) => Array.from({ length: count }, (_, index) => card(`品${index}`));

function expectSameCards(expected: Expected, { state }: Screen) {
  const ahead = state.entries.slice(state.index);
  const keys = state.entries.map(({ key }) => key);
  expect(ahead.map((entry) => entry.card.id).toSorted()).toEqual([...expected.waiting].toSorted());
  expect(state.likes.map(({ id }) => id).toSorted()).toEqual([...expected.liked].toSorted());
  expect(keys).toEqual([...new Set(keys)]);
  expect(state.entries.map(({ decision }) => decision !== null)).toEqual(
    state.entries.map((_, position) => position < state.index),
  );
}

const decide = (decision: Decision): Operation => ({
  check: ({ waiting }) => waiting.size > 0,
  run(expected, screen) {
    const top = screen.state.entries[screen.state.index];
    if (!top) {
      throw new Error("残っているカードが出ていません");
    }
    const { key, card } = top;
    const choice = ++screen.choices;
    screen.state = reduce(screen.state, { type: "decided", key, decision, choice });
    screen.unanswered.push({ key, choice, card });

    expected.waiting.delete(card.id);
    expected.liked.delete(card.id);
    if (decision === "like") {
      expected.liked.add(card.id);
    }
    expected.decided.push(card.id);
    expected.sending.push({ id: card.id, undone: false });
    expectSameCards(expected, screen);
  },
  toString: () => (decision === "like" ? "ほしい" : "見送る"),
});

const undo: Operation = {
  check: ({ decided }) => decided.length > 0,
  run(expected, screen) {
    const key = screen.state.entries[screen.state.index - 1]?.key ?? "";
    screen.state = reduce(screen.state, { type: "undone", key });

    const id = expected.decided.pop() ?? "";
    expected.waiting.add(id);
    expected.liked.delete(id);
    expected.sending
      .filter((request) => request.id === id)
      .forEach((request) => {
        request.undone = true;
      });
    expectSameCards(expected, screen);
  },
  toString: () => "戻す",
};

const answer = (result: "届いた" | "送れなかった", pick: number): Operation => ({
  check: ({ sending }) => sending.length > 0,
  run(expected, screen) {
    const picked = expected.sending[pick % expected.sending.length]?.id;
    const oldest = expected.sending.findIndex(({ id }) => id === picked);
    const [sent] = expected.sending.splice(oldest, 1);
    const [request] = screen.unanswered.splice(oldest, 1);
    if (!sent || !request) {
      throw new Error("返事を待つ送信がありません");
    }
    const { key, choice, card } = request;
    if (result === "送れなかった" && stands(screen.state, key, choice)) {
      screen.state = reduce(screen.state, { type: "returned", card, choice });
    }

    if (result === "送れなかった" && !sent.undone) {
      expected.waiting.add(sent.id);
      expected.liked.delete(sent.id);
    }
    expectSameCards(expected, screen);
  },
  toString: () => `${pick}番目の送信が${result}`,
});

const refill: Operation = {
  check: () => true,
  run(expected, screen) {
    const added = card(`続き${++screen.refills}`);
    const cards = [...[...expected.waiting].map(card), added];
    screen.state = reduce(screen.state, {
      type: "refilled",
      offerId: "渡す品",
      deck: { cards, hasMore: false, hasPassed: false, likes: [] },
    });

    expected.waiting.add(added.id);
    expectSameCards(expected, screen);
  },
  toString: () => "続きを読み込む",
};

const pick = nat(3);
const failuresPileUp = [
  constantFrom(decide("like"), decide("pass")),
  constantFrom(decide("like"), decide("pass")),
  pick.map((at) => answer("送れなかった", at)),
  pick.map((at) => answer("送れなかった", at)),
];
const operations = commands(
  [...failuresPileUp, constant(undo), constantFrom(answer("届いた", 0), refill)],
  { maxCommands: 30, size: "max" },
);

describe("カードの行き先", () => {
  it("決める、戻す、送信の成否、続きの読み込みがどの順に起きた時も、決めていないカードが1枚ずつ残ること", async () => {
    const sameOperationsEveryRun = { seed: 2026, numRuns: 5000 };

    await assert(
      property(integer({ min: 1, max: 3 }), operations, (count, sequence) => {
        const cards = cardsOf(count);
        const start = () => ({
          model: {
            waiting: new Set(cards.map(({ id }) => id)),
            liked: new Set<string>(),
            decided: [],
            sending: [],
          },
          real: {
            state: {
              offerId: "渡す品",
              entries: fresh(cards),
              index: 0,
              hasMore: false,
              hasPassed: false,
              likes: [],
            },
            choices: 0,
            refills: 0,
            unanswered: [],
          },
        });

        modelRun<Expected, Screen, Expected>(start, sequence);
      }),
      sameOperationsEveryRun,
    );
  });
});
