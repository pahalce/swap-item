import { parse } from "valibot";
import { describe, expect, it } from "vite-plus/test";
import { setupTestD1 } from "../../../../tests/d1.ts";
import { storeItem } from "../../../../tests/stored-item.ts";
import { proposalId } from "../../../modules/exchange/domain.ts";
import { itemId } from "../../../modules/item/domain.ts";
import { ownerId } from "../../../modules/shared/domain.ts";
import { d1Discovery } from "./discovery.ts";
import { d1Matching } from "./matching.ts";
import { d1Proposals } from "./proposals.ts";

const d1 = setupTestD1();
const pair = (give: string, target: string) => ({
  itemId: parse(itemId, give),
  targetId: parse(itemId, target),
});
const like = (give: string, target: string) =>
  d1Discovery(d1.client).register(parse(ownerId, give), pair(give, target), `${give}-${target}`);
async function likeEachOther(one: string, other: string) {
  await like(one, other);
  await like(other, one);
}
const match = (give: string, target: string, id: string) =>
  d1Matching(d1.client).matchIfMutual(pair(give, target), parse(proposalId, id), 1);
async function storeItems(...owners: Array<string>) {
  for (const owner of owners) {
    await storeItem(d1.db, { id: owner, owner, tags: ["本"] });
  }
}

describe("D1のマッチの作成", () => {
  it("お互いに「ほしい」に入れている時、それぞれの渡す品と受け取る品を取り違えずに作ること", async () => {
    await storeItems("a", "b", "c");
    await likeEachOther("a", "b");
    await like("a", "c");

    const created = await match("a", "b", "p");
    const oneSided = await match("a", "c", "q");

    expect(created).toBe("p");
    expect(oneSided).toBeNull();
    const { results } = await d1.db
      .prepare("SELECT proposal,owner,give,receive FROM participants ORDER BY give")
      .all();
    expect(results).toEqual([
      { proposal: "p", owner: "a", give: "a", receive: "b" },
      { proposal: "p", owner: "b", give: "b", receive: "a" },
    ]);
  });

  it("双方の操作が同時に届いた時、マッチは1件だけになり、どちらにも同じマッチを返すこと", async () => {
    await storeItems("a", "b");
    await likeEachOther("a", "b");

    const [mine, theirs] = await Promise.all([match("a", "b", "p"), match("b", "a", "q")]);

    expect(mine).not.toBeNull();
    expect(theirs).toBe(mine);
    expect(await d1Proposals(d1.client).offers(parse(ownerId, "a"))).toHaveLength(1);
  });

  it("「ほしい」がそろった後に片方の品が別の人と交換済みになった時、マッチを作らないこと", async () => {
    await storeItems("a", "b");
    await likeEachOther("a", "b");
    await d1.db.prepare("UPDATE items SET exchanged=1 WHERE id='b'").run();

    const created = await match("a", "b", "p");

    expect(created).toBeNull();
    expect(await d1Proposals(d1.client).offers(parse(ownerId, "a"))).toEqual([]);
  });

  it("「ほしい」がそろった後に片方が外した時、マッチを作らないこと", async () => {
    await storeItems("a", "b");
    await likeEachOther("a", "b");
    await d1Discovery(d1.client).remove(parse(ownerId, "a"), pair("a", "b"));

    const created = await match("b", "a", "p");

    expect(created).toBeNull();
  });
});
