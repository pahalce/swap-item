import { d1Discovery } from "./discovery.ts";
import { parse } from "valibot";
import { describe, it, expect } from "vite-plus/test";
import { setupTestD1 } from "../../../../tests/d1.ts";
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
    await items.add({
      id: item(id),
      owner: owner(id),
      title: null,
      description: "本",
      preference: null,
      photo: "https://example.org/item.jpg",
      video: null,
      tags: parse(tags, ["本"]),
      status: "draft",
      createdAt: 0,
    });
    await items.setCriteria(owner(id), item(id), wanted(["本"]));
  }
  return items;
}
function pair(a: string, b: string) {
  const matched = { kind: "criteria", tags: parse(tags, ["本"]) } as const;
  return [
    { give: item(a), owner: owner(a), receive: item(b), revision: 1, matched },
    { give: item(b), owner: owner(b), receive: item(a), revision: 1, matched },
  ];
}
describe("D1の提案作成", () => {
  it("探索後に条件が変わった時、古い版の提案を作成しないこと", async () => {
    // Arrange
    const items = await prepareItems(["a", "b"]);
    const repository = d1Matching(d1.client);
    const candidate = pair("a", "b");
    await items.setCriteria(owner("b"), item("b"), wanted(["時計"]));

    // Act
    const created = await repository.propose(proposal("old"), 1, candidate);

    // Assert
    expect(created).toBe(false);
    expect(await d1Proposals(d1.client).offers(owner("a"))).toEqual([]);
  });
  it("探索後に別の交換が成立した時、成立済みの品を再提案せず次回の探索からも外すこと", async () => {
    // Arrange
    await prepareItems(["a", "b", "c"]);
    const repository = d1Matching(d1.client);
    const proposals = d1Proposals(d1.client);
    const candidate = pair("a", "c");
    await repository.propose(proposal("first"), 1, pair("a", "b"));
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
    const created = await repository.propose(proposal("second"), 2, candidate);
    const listings = await repository.listings();

    // Assert
    expect(created).toBe(false);
    expect(await proposals.offers(owner("c"))).toEqual([]);
    expect(listings.map((item) => item.id)).toEqual(["c"]);
  });
  it("同じ品に4件の候補が同時に届いた時、未成立の提案が3件に収まること", async () => {
    // Arrange
    await prepareItems(["a", "b", "c", "d", "e"]);
    const repository = d1Matching(d1.client);

    // Act
    const results = await Promise.all(
      ["b", "c", "d", "e"].map((id) => repository.propose(proposal(id), 1, pair("a", id))),
    );

    // Assert
    expect(results.filter(Boolean)).toHaveLength(3);
    expect(await d1Proposals(d1.client).offers(owner("a"))).toHaveLength(3);
    expect((await repository.listings()).find((item) => item.id === "a")?.pending).toBe(3);
  });
  it("中断後にリポジトリを作り直した時、D1から再開位置を復元できること", async () => {
    // Arrange
    const position = { size: 3, path: [item("a"), item("b")] };
    await d1Matching(d1.client).savePosition(position);

    // Act
    const cursor = await d1Matching(d1.client).loadPosition();

    // Assert
    expect(cursor).toEqual(position);
  });
});

it("探索後に個別候補を解除して再登録した時、解除前の候補で提案を保存できないこと", async () => {
  // Arrange
  const items = await prepareItems(["a", "b"]);
  await items.setCriteria(owner("a"), item("a"), wanted(["時計"]));
  const discovery = d1Discovery(d1.client);
  const target = { itemId: item("a"), targetId: item("b") };
  await discovery.register(owner("a"), target, "old");
  const candidate = pair("a", "b").map((member) =>
    member.owner === "a"
      ? { ...member, revision: 2, matched: { kind: "interest", interestId: "old" } as const }
      : member,
  );
  await discovery.remove(owner("a"), target);
  await discovery.register(owner("a"), target, "new");

  // Act
  const saved = await d1Matching(d1.client).propose(proposal("stale"), 1, candidate);

  // Assert
  expect(saved).toBe(false);
  expect(await d1Proposals(d1.client).offers(owner("a"))).toEqual([]);
});
