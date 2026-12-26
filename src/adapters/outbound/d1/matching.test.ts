import { d1Discovery } from "./discovery.ts";
import { parse } from "valibot";
import { describe, it, expect } from "vite-plus/test";
import { setupTestD1 } from "../../../../tests/d1.ts";
import { draftItem } from "../../../../tests/items.ts";
import { proposalId } from "../../../modules/exchange/domain.ts";
import { itemId, listing, tags } from "../../../modules/item/domain.ts";
import { ownerId } from "../../../modules/shared/domain.ts";
import { d1Items } from "./items.ts";
import { d1Matching } from "./matching.ts";
import { d1Proposals } from "./proposals.ts";

const d1 = setupTestD1();
const owner = (value: string) => parse(ownerId, value);
const item = (value: string) => parse(itemId, value);
const proposal = (value: string) => parse(proposalId, value);
const wanted = (...alternatives: Array<Array<string>>) =>
  parse(listing.entries.criteria, alternatives);
async function prepareItems(owners: Array<string>) {
  const items = d1Items(d1.client);
  for (const id of owners) {
    await items.add(draftItem(id, id));
    await items.setCriteria(owner(id), item(id), wanted(["本"]));
  }
  return items;
}
function pair(a: string, b: string) {
  const matched = { kind: "criteria", tags: parse(tags, ["本"]) } as const;
  return [
    { give: item(a), owner: owner(a), receive: item(b), revision: 1, matched },
    { give: item(b), owner: owner(b), receive: item(a), revision: 1, matched },
  ] as const;
}
describe("D1の提案作成", () => {
  it("探索後に条件が変わった時、古い版の提案を作成しないこと", async () => {
    // Arrange
    const items = await prepareItems(["a", "b"]);
    const repository = d1Matching(d1.client);
    const candidate = pair("a", "b");
    await items.setCriteria(owner("b"), item("b"), wanted(["時計"]));

    // Act
    const created = await repository.propose([{ id: proposal("old"), members: candidate }], 1);

    // Assert
    expect(created).toEqual([]);
    expect(await d1Proposals(d1.client).offers(owner("a"))).toEqual([]);
  });
  it("探索後に別の交換が成立した時、成立済みの品を再提案せず相手の候補からも外すこと", async () => {
    // Arrange
    await prepareItems(["a", "b", "c"]);
    const repository = d1Matching(d1.client);
    const proposals = d1Proposals(d1.client);
    const candidate = pair("a", "c");
    await repository.propose([{ id: proposal("first"), members: pair("a", "b") }], 1);
    await proposals.saveDecision({
      owner: owner("a"),
      proposalId: proposal("first"),
      decision: "approve",
      status: "pending",
      expectedVotes: 0,
    });
    await proposals.saveDecision({
      owner: owner("b"),
      proposalId: proposal("first"),
      decision: "approve",
      status: "accepted",
      expectedVotes: 1,
    });

    // Act
    const created = await repository.propose([{ id: proposal("second"), members: candidate }], 2);
    const around = await repository.around(item("c"));

    // Assert
    expect(created).toEqual([]);
    expect(await proposals.offers(owner("c"))).toEqual([]);
    expect(around?.others).toEqual([]);
  });
  it("一度に複数の組を渡した時、有効な組だけ提案を作り、参加者を取り違えないこと", async () => {
    // Arrange
    const items = await prepareItems(["a", "b", "c", "d"]);
    await items.setCriteria(owner("c"), item("c"), wanted(["時計"]));
    const pairs = ["b", "c", "d"].map((id) => ({ id: proposal(id), members: pair("a", id) }));

    // Act
    const created = await d1Matching(d1.client).propose(pairs, 1);

    // Assert
    expect(created.toSorted()).toEqual(["b", "d"]);
    const { results } = await d1.db
      .prepare("SELECT proposal,give,receive FROM participants ORDER BY proposal,give")
      .all();
    expect(results).toEqual([
      { proposal: "b", give: "a", receive: "b" },
      { proposal: "b", give: "b", receive: "a" },
      { proposal: "d", give: "a", receive: "d" },
      { proposal: "d", give: "d", receive: "a" },
    ]);
  });
  it("双方の操作から同じ組が同時に届いた時、提案は1件だけになり、どちらにも同じ提案を返すこと", async () => {
    // Arrange
    await prepareItems(["a", "b"]);
    const repository = d1Matching(d1.client);
    const same = [{ id: proposal("same"), members: pair("a", "b") }];

    // Act
    const results = await Promise.all([repository.propose(same, 1), repository.propose(same, 2)]);

    // Assert
    expect(results).toEqual([["same"], ["same"]]);
    expect(await d1Proposals(d1.client).offers(owner("a"))).toMatchObject([{ size: 2 }]);
  });
});

it("探索後に個別候補を解除して再登録した時、解除前の候補で提案を保存できないこと", async () => {
  // Arrange
  const items = await prepareItems(["a", "b"]);
  await items.setCriteria(owner("a"), item("a"), wanted(["時計"]));
  const discovery = d1Discovery(d1.client);
  const target = { itemId: item("a"), targetId: item("b") };
  await discovery.register(owner("a"), target, "old");
  const [mine, theirs] = pair("a", "b");
  const candidate = [
    { ...mine, revision: 2, matched: { kind: "interest", interestId: "old" } },
    theirs,
  ] as const;
  await discovery.remove(owner("a"), target);
  await discovery.register(owner("a"), target, "new");

  // Act
  const saved = await d1Matching(d1.client).propose(
    [{ id: proposal("stale"), members: candidate }],
    1,
  );

  // Assert
  expect(saved).toEqual([]);
  expect(await d1Proposals(d1.client).offers(owner("a"))).toEqual([]);
});
