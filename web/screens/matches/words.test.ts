import { describe, expect, it } from "vite-plus/test";
import type { MatchesData } from "../../contract.ts";
import { item, offer } from "./fixture.ts";
import { consequenceOf, onwardFrom, outcomeOf, remarkOn } from "./words.ts";

const camera = item("camera", "フィルムカメラ");
const settled = offer("settled", {
  status: "accepted",
  decision: "approve",
  approvals: 2,
  receive: camera,
});
const lost = offer("lost", { status: "cancelled", decision: "approve", approvals: 1 });
const rival = offer("rival", { receive: camera });

describe("決めると起きること", () => {
  it.each([
    {
      name: "相手がまだ決めていない",
      approvals: 0,
      others: [],
      text: "相手も決めると成立します。",
    },
    { name: "相手が先に決めた", approvals: 1, others: [], text: "決めるとすぐに成立します。" },
    {
      name: "同じ品のほかのマッチがある",
      approvals: 1,
      others: [rival],
      text: "決めるとすぐに成立し、同じ品のほかのマッチ1件は終わります。",
    },
  ])("$name 時、「$text」と伝えること", ({ approvals, others, text }) => {
    const deciding = offer("deciding", { approvals });

    expect(consequenceOf(deciding, [deciding, ...others])).toBe(text);
  });
});

describe("終わったマッチの理由", () => {
  it.each([
    {
      name: "自分がやめた",
      ended: offer("a", { status: "declined", decision: "decline" }),
      remark: "交換しないと決めました",
      title: "交換しないと決めました",
    },
    {
      name: "相手がやめた",
      ended: offer("a", { status: "declined" }),
      remark: "相手は交換しないことにしました",
      title: "このマッチは終わりました",
    },
    {
      name: "品が選べなくなった",
      ended: offer("a", { status: "cancelled" }),
      remark: "この交換は選べなくなりました",
      title: "このマッチは終わりました",
    },
  ])("$name 時、一覧と詳細で理由が分かること", ({ ended, remark, title }) => {
    expect(remarkOn(ended, [ended])).toBe(remark);
    expect(outcomeOf(ended, [ended]).title).toBe(title);
  });

  it("同じ品の別の交換が成立した時、何と交換するかが分かり、そこへ進めること", () => {
    const data: MatchesData = { offers: [lost, settled], stock: "none" };

    expect(outcomeOf(lost, data.offers)).toEqual({
      title: "ほかの交換が成立しました",
      text: "「小説の文庫本セット」は「フィルムカメラ」と交換します。",
    });
    expect(onwardFrom(lost, data).href).toBe("/items/proposals/settled");
  });
});

describe("受け取る品が同じマッチ", () => {
  const burner = item("burner", "キャンプ用バーナー");
  const forBurner = offer("for-burner", { give: burner });

  it("まだ決めていない時、決めると終わると先に伝えること", () => {
    const deciding = offer("deciding");

    expect(consequenceOf(deciding, [deciding, forBurner])).toContain(
      "同じ品のほかのマッチ1件は終わります。",
    );
  });

  it("別の品との交換が成立した時、その交換で受け取ると分かること", () => {
    const done = offer("done", { status: "accepted", decision: "approve", approvals: 2 });
    const ended: typeof forBurner = { ...forBurner, status: "cancelled" };

    expect(outcomeOf(ended, [ended, done]).text).toBe(
      "「ステンレスケトル」は「小説の文庫本セット」との交換で受け取ります。",
    );
  });
});

describe("決めた後の行き先", () => {
  it("まだ決めていないマッチがある時、相手が先に決めたものから勧めること", () => {
    const invited = offer("invited", { approvals: 1 });
    const data: MatchesData = { offers: [settled, rival, invited], stock: "ready" };

    expect(onwardFrom(settled, data)).toEqual({
      href: "/items/proposals/invited",
      label: "次のマッチを決める",
    });
  });

  it.each([
    { stock: "ready", href: "/items/swipe" },
    { stock: "unpublished", href: "/items/mine" },
    { stock: "none", href: "/guide" },
  ] as const)("渡す品が $stock の時、$href へ勧めること", ({ stock, href }) => {
    expect(onwardFrom(settled, { offers: [settled], stock }).href).toBe(href);
  });
});
