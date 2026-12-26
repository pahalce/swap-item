import { describe, expect, it } from "vite-plus/test";
import { setupTestD1 } from "../../../../tests/d1.ts";
import { storeItem, storeProposal } from "../../../../tests/stored-item.ts";

const d1 = setupTestD1();
const migrationsBeforeRemovingKeyOwners = 13;
const migrationsBeforePairs = 14;

async function migrateWithBothKindsOfOwners() {
  const { migrate } = await d1.rewindTo(migrationsBeforeRemovingKeyOwners);
  await d1.db.batch(
    ["taro", "hanako"].map((owner) =>
      d1.db.prepare("INSERT INTO accounts VALUES (?,?,NULL,0)").bind(owner, owner),
    ),
  );
  const give = (id: string, owner: string) =>
    storeItem(d1.db, { id, owner, tags: ["本"], video: "/items/videos/" + id });
  await give("太郎の品", "taro");
  await give("花子の品", "hanako");
  await give("鍵の人の品", "key-owner");
  await storeProposal(d1.db, {
    members: [
      { owner: "taro", give: "太郎の品", receive: "花子の品" },
      { owner: "hanako", give: "花子の品", receive: "太郎の品" },
    ],
  });
  await storeProposal(d1.db, {
    members: [
      { owner: "taro", give: "太郎の品", receive: "鍵の人の品" },
      { owner: "key-owner", give: "鍵の人の品", receive: "太郎の品" },
    ],
  });
  await d1.db.batch([
    d1.db.prepare("INSERT INTO interests(id,give,target) VALUES ('残る','太郎の品','花子の品')"),
    d1.db.prepare(
      "INSERT INTO interests(id,give,target) VALUES ('消える','太郎の品','鍵の人の品')",
    ),
    d1.db.prepare("INSERT INTO passes VALUES ('taro','花子の品',0),('taro','鍵の人の品',0)"),
  ]);
  await migrate();
}
const column = async (sql: string) =>
  (await d1.db.prepare(sql).all<{ value: string }>()).results.map(({ value }) => value);

describe("鍵だけの利用者を消すマイグレーション", () => {
  it("ログインできる利用者のデータがある時、品・提案・候補・見送りが残ること", async () => {
    await migrateWithBothKindsOfOwners();

    expect(await column("SELECT owner AS value FROM items ORDER BY owner")).toEqual([
      "hanako",
      "taro",
    ]);
    expect(await column("SELECT owner AS value FROM participants ORDER BY owner")).toEqual([
      "hanako",
      "taro",
    ]);
    expect(await column("SELECT id AS value FROM interests")).toEqual(["残る"]);
    expect(await column("SELECT target AS value FROM passes")).toEqual(["花子の品"]);
  });

  it("鍵の利用者の品に動画がある時、定期実行が動画を消せるよう記録を残すこと", async () => {
    await migrateWithBothKindsOfOwners();

    expect(await column("SELECT id AS value FROM pending_videos")).toEqual(["鍵の人の品"]);
  });
});

describe("交換を2人だけにするマイグレーション", () => {
  it("返事待ちの提案がある時、3人の提案だけを取りやめること", async () => {
    const { migrate } = await d1.rewindTo(migrationsBeforePairs);
    const owners = ["a", "b", "c"];
    for (const id of owners) {
      await storeItem(d1.db, { id, owner: id, tags: ["本"] });
    }
    const cycle = (members: Array<string>) =>
      storeProposal(d1.db, {
        members: members.map((owner, i) => ({
          owner,
          give: owner,
          receive: members[(i + 1) % members.length] ?? owner,
        })),
      });
    const pair = await cycle(["a", "b"]);
    const three = await cycle(owners);

    await migrate();

    const { results } = await d1.db.prepare("SELECT id,status FROM proposals").all();
    expect(results).toHaveLength(2);
    expect(results).toEqual(
      expect.arrayContaining([
        { id: pair, status: "pending" },
        { id: three, status: "cancelled" },
      ]),
    );
  });
});
