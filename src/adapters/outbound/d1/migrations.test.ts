import { describe, expect, it } from "vite-plus/test";
import { setupTestD1 } from "../../../../tests/d1.ts";
import { storeItem } from "../../../../tests/stored-item.ts";

const d1 = setupTestD1();
const migrationsBeforeOptionalReason = 16;

async function storeProposal(members: Array<{ owner: string; give: string; receive: string }>) {
  const id = members.map(({ give }) => give).join("と");
  const participant = d1.db.prepare(
    "INSERT INTO participants(proposal,owner,give,receive,reason) VALUES (?,?,?,?,'')",
  );
  await d1.db.batch([
    d1.db.prepare("INSERT INTO proposals(id,created_at) VALUES (?,0)").bind(id),
    ...members.map(({ owner, give, receive }) => participant.bind(id, owner, give, receive)),
  ]);
}

describe("参加者の表を作り直すマイグレーション", () => {
  it("返事のあるマッチがある時、参加者の品と返事と「ほしい」の記録が残ること", async () => {
    const { migrate } = await d1.rewindTo(migrationsBeforeOptionalReason);
    for (const id of ["a", "b"]) {
      await storeItem(d1.db, { id, owner: id, tags: ["本"] });
    }
    await storeProposal([
      { owner: "a", give: "a", receive: "b" },
      { owner: "b", give: "b", receive: "a" },
    ]);
    await d1.db
      .prepare("UPDATE participants SET decision='approve',interest_id='選択' WHERE owner='a'")
      .run();

    await migrate();

    const { results } = await d1.db
      .prepare("SELECT owner,give,receive,interest_id,decision FROM participants ORDER BY owner")
      .all();
    expect(results).toEqual([
      { owner: "a", give: "a", receive: "b", interest_id: "選択", decision: "approve" },
      { owner: "b", give: "b", receive: "a", interest_id: null, decision: null },
    ]);
  });
});
