import {
  assert,
  commands,
  constant,
  constantFrom,
  integer,
  modelRun,
  nat,
  oneof,
  property,
} from "fast-check";
import type { Command } from "fast-check";
import { describe, expect, it } from "vite-plus/test";
import type { DealtCard, Item } from "../../contract.ts";
import type { Decision } from "../../ui/motion.ts";
import { openDeck, reduce, stands } from "./session-state.ts";
import type { State } from "./session-state.ts";

type Request = { key: string; choice: number; decision: Decision } & (
  | { kind: "選択"; card: DealtCard }
  | { kind: "取り消し"; card: Item }
);
type Screen = { state: State; choices: number; refills: number; unanswered: Array<Request> };
type Expected = {
  waiting: Set<string>;
  liked: Set<string>;
  decided: Array<{ id: string; decision: Decision }>;
  sending: Array<{ kind: Request["kind"]; id: string; decision: Decision; undone: boolean }>;
  delivered: Set<string>;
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
    screen.unanswered.push({ kind: "選択", key, choice, card, decision });

    expected.waiting.delete(card.id);
    expected.liked.delete(card.id);
    if (decision === "like") {
      expected.liked.add(card.id);
    }
    expected.decided.push({ id: card.id, decision });
    expected.sending.push({ kind: "選択", id: card.id, decision, undone: false });
    expectSameCards(expected, screen);
  },
  toString: () => (decision === "like" ? "ほしい" : "見送る"),
});

const undo: Operation = {
  check: ({ decided }) => decided.length > 0,
  run(expected, screen) {
    const last = screen.state.entries[screen.state.index - 1];
    const undone = expected.decided.pop();
    if (!last?.decision || !undone) {
      throw new Error("戻せるカードがありません");
    }
    const { key, card, decision } = last;
    const choice = ++screen.choices;
    screen.state = reduce(screen.state, { type: "undone", key, choice });
    screen.unanswered.push({ kind: "取り消し", key, choice, card, decision });

    const { id } = undone;
    expected.waiting.add(id);
    expected.liked.delete(id);
    expected.sending
      .filter((request) => request.id === id)
      .forEach((request) => {
        request.undone = true;
      });
    expected.sending.push({ kind: "取り消し", ...undone, undone: false });
    expectSameCards(expected, screen);
  },
  toString: () => "戻す",
};

const unlike = (pick: number): Operation => ({
  check: ({ liked }) => liked.size > 0,
  run(expected, screen) {
    const card = screen.state.likes[pick % screen.state.likes.length];
    if (!card) {
      throw new Error("「ほしい」に外せるカードがありません");
    }
    const choice = ++screen.choices;
    screen.state = reduce(screen.state, { type: "unliked", id: card.id, choice });
    screen.unanswered.push({ kind: "取り消し", key: card.id, choice, card, decision: "like" });

    expected.liked.delete(card.id);
    expected.sending.push({ kind: "取り消し", id: card.id, decision: "like", undone: false });
    expectSameCards(expected, screen);
  },
  toString: () => `「ほしい」の${pick}番目を外す`,
});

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
    const { kind, key, choice, card, decision } = request;
    const liked = { ...card, match: null, ended: false };
    const arrived = {
      選択: decision === "like" ? liked : ("none" as const),
      取り消し: decision === "like" ? ("none" as const) : ("unchanged" as const),
    };
    screen.state = reduce(screen.state, {
      type: "settled",
      offerId: "渡す品",
      id: card.id,
      choice,
      delivered: result === "届いた" ? arrived[kind] : "unchanged",
    });
    if (result === "送れなかった" && kind === "選択" && stands(screen.state, key, choice)) {
      screen.state = reduce(screen.state, { type: "returned", card, choice });
    }

    if (result === "届いた" && sent.kind === "選択" && sent.decision === "like") {
      expected.delivered.add(sent.id);
    } else if (result === "届いた" && !(sent.kind === "取り消し" && sent.decision === "pass")) {
      expected.delivered.delete(sent.id);
    }
    if (result === "送れなかった" && sent.kind === "選択" && !sent.undone) {
      expected.waiting.add(sent.id);
    }
    const allAnswered = !expected.sending.some(({ id }) => id === sent.id);
    if (allAnswered && expected.delivered.has(sent.id)) {
      expected.liked.add(sent.id);
    } else if (allAnswered) {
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
      deck: { cards, hasMore: false, hasPassed: false, likes: [], unansweredPairs: [] },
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
  [
    ...failuresPileUp,
    constant(undo),
    oneof(
      pick.map((at) => answer("届いた", at)),
      constant(refill),
      pick.map(unlike),
    ),
  ],
  { maxCommands: 30, size: "max" },
);

describe("カードの行き先", () => {
  it("決める、戻す、外す、それぞれの送信の成否、続きの読み込みがどの順に起きた時も、決めていないカードが1枚ずつ残り、「ほしい」が、返事を待つ間は最後の操作と、返事がそろった後はサーバーに届いた内容と一致すること", async () => {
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
            delivered: new Set<string>(),
          },
          real: {
            state: openDeck("渡す品", {
              cards,
              hasMore: false,
              hasPassed: false,
              likes: [],
              unansweredPairs: [],
            }),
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
