import { d1Discovery } from "./discovery.ts";
import { parse } from "valibot";
import { describe, it, expect } from "vite-plus/test";
import { setupTestD1 } from "../../../../tests/d1.ts";
import { draftItem } from "../../../../tests/items.ts";
import { storeItem } from "../../../../tests/stored-item.ts";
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
    await items.setCriteriaAndCancelProposals(owner(id), item(id), wanted(["本"]));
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
    const items = await prepareItems(["a", "b"]);
    const repository = d1Matching(d1.client);
    const candidate = pair("a", "b");
    await items.setCriteriaAndCancelProposals(owner("b"), item("b"), wanted(["時計"]));

    const created = await repository.proposeStillValid(
      [{ id: proposal("old"), members: candidate }],
      1,
    );

    expect(created).toEqual([]);
    expect(await d1Proposals(d1.client).offers(owner("a"))).toEqual([]);
  });
  it("探索後に別の交換が成立した時、成立済みの品を再提案せず相手の候補からも外すこと", async () => {
    await prepareItems(["a", "b", "c"]);
    const repository = d1Matching(d1.client);
    const proposals = d1Proposals(d1.client);
    const candidate = pair("a", "c");
    await repository.proposeStillValid([{ id: proposal("first"), members: pair("a", "b") }], 1);
    await proposals.saveDecisionIfVotesUnchanged({
      owner: owner("a"),
      proposalId: proposal("first"),
      decision: "approve",
      status: "pending",
      expectedVotes: 0,
    });
    await proposals.saveDecisionIfVotesUnchanged({
      owner: owner("b"),
      proposalId: proposal("first"),
      decision: "approve",
      status: "accepted",
      expectedVotes: 1,
    });

    const created = await repository.proposeStillValid(
      [{ id: proposal("second"), members: candidate }],
      2,
    );
    const around = await repository.around(item("c"));

    expect(created).toEqual([]);
    expect(await proposals.offers(owner("c"))).toEqual([]);
    expect(around?.others).toEqual([]);
  });
  it("一度に複数の組を渡した時、有効な組だけ提案を作り、参加者を取り違えないこと", async () => {
    const items = await prepareItems(["a", "b", "c", "d"]);
    await items.setCriteriaAndCancelProposals(owner("c"), item("c"), wanted(["時計"]));
    const pairs = ["b", "c", "d"].map((id) => ({ id: proposal(id), members: pair("a", id) }));

    const created = await d1Matching(d1.client).proposeStillValid(pairs, 1);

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
    await prepareItems(["a", "b"]);
    const repository = d1Matching(d1.client);
    const same = [{ id: proposal("same"), members: pair("a", "b") }];

    const results = await Promise.all([
      repository.proposeStillValid(same, 1),
      repository.proposeStillValid(same, 2),
    ]);

    expect(results).toEqual([["same"], ["same"]]);
    expect(await d1Proposals(d1.client).offers(owner("a"))).toMatchObject([{ size: 2 }]);
  });
});

it("相手の品が複数ある時、希望のタグがすべてそろう品か個別に選んだ品だけを候補として読むこと", async () => {
  await Promise.all([
    storeItem(d1.db, { id: "mine", owner: "me", tags: ["本"], wants: "カメラ" }),
    storeItem(d1.db, { id: "both", owner: "a", tags: ["カメラ", "黒"] }),
    storeItem(d1.db, { id: "half", owner: "b", tags: ["カメラ"] }),
    storeItem(d1.db, { id: "similar", owner: "c", tags: ["カメラケース", "黒"] }),
    storeItem(d1.db, { id: "liked", owner: "d", tags: ["靴"] }),
  ]);
  await d1.db
    .prepare("UPDATE items SET criteria=? WHERE id='mine'")
    .bind(JSON.stringify([["時計"], ["カメラ", "黒"]]))
    .run();
  await d1Discovery(d1.client).register(
    owner("me"),
    { itemId: item("mine"), targetId: item("liked") },
    "interest",
  );

  const around = await d1Matching(d1.client).around(item("mine"));

  expect(around?.others.map(({ id }) => id).toSorted()).toEqual(["both", "liked"]);
});

it("探索後に個別候補を解除して再登録した時、解除前の候補で提案を保存できないこと", async () => {
  const items = await prepareItems(["a", "b"]);
  await items.setCriteriaAndCancelProposals(owner("a"), item("a"), wanted(["時計"]));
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

  const saved = await d1Matching(d1.client).proposeStillValid(
    [{ id: proposal("stale"), members: candidate }],
    1,
  );

  expect(saved).toEqual([]);
  expect(await d1Proposals(d1.client).offers(owner("a"))).toEqual([]);
});
