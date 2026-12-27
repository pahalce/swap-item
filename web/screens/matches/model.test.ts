import { describe, expect, it } from "vite-plus/test";
import { offer } from "./fixture.ts";
import { withoutGoingBack } from "./model.ts";

const data = (...offers: ReadonlyArray<ReturnType<typeof offer>>) => ({
  offers: [...offers],
  stock: "ready" as const,
});
const undecided = offer("a");
const invited = offer("a", { approvals: 1 });
const approved = offer("a", { decision: "approve", approvals: 1 });
const accepted = offer("a", { status: "accepted", decision: "approve", approvals: 2 });
const cancelled = offer("a", { status: "cancelled" });

describe("遅れて届いた情報", () => {
  it.each([
    { name: "返事をする前の状態が後から届いた", known: approved, late: undecided },
    { name: "相手が決める前の状態が後から届いた", known: invited, late: undecided },
    { name: "成立する前の状態が後から届いた", known: accepted, late: approved },
    { name: "終わる前の状態が後から届いた", known: cancelled, late: invited },
  ])("$name 時、進んだ状態を保つこと", ({ known, late }) => {
    const shown = withoutGoingBack(data(known), data(late));

    expect(shown.offers).toEqual([known]);
  });

  it("新しいマッチと、進んだ状態が届いた時、どちらも反映すること", () => {
    const fresh = offer("b");

    const shown = withoutGoingBack(data(undecided), data(fresh, accepted));

    expect(shown.offers).toEqual([fresh, accepted]);
  });
});
