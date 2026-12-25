import { describe, expect, it } from "vite-plus/test";
import { setupTestD1 } from "../tests/d1.ts";
import { services } from "./composition.ts";
import app from "./index.ts";

const d1 = setupTestD1();
async function member() {
  const keys = await services(d1.db).onboarding.signUp();
  const token = await services(d1.db).login(keys.muse);
  return { owner: keys.owner, cookie: `item_session=${token}` };
}
async function add(owner: string, title: string, tag: string, want: string) {
  await d1.db
    .prepare("INSERT INTO items(id,owner,title,tags,criteria) VALUES (?,?,?,?,?)")
    .bind(crypto.randomUUID(), owner, title, JSON.stringify([tag]), JSON.stringify([[want]]))
    .run();
}
// 本人 → C → B → 本人 の3人の循環
async function circle() {
  const [me, b, c] = [await member(), await member(), await member()];
  await add(me.owner, "わたしのギター", "ギター", "双眼鏡");
  await add(b.owner, "届く双眼鏡<script>", "双眼鏡", "ケトル");
  await add(c.owner, "だれかの秘密のケトル", "ケトル", "ギター");
  await services(d1.db).findExchanges();
  const row = await d1.db.prepare("SELECT id FROM proposals").first<{ id: string }>();
  if (!row) {
    throw new Error("提案が作られませんでした");
  }
  return { me, b, c, id: row.id };
}
const env = () => ({ DB: d1.db, PHOTOS: d1.photos });
const open = (cookie = "") => app.request("/items/proposals", { headers: { cookie } }, env());
const respond = (id: string, cookie: string, decision: string, origin = "https://localhost") =>
  app.request(
    `https://localhost/items/proposals/${id}`,
    {
      method: "POST",
      headers: { cookie, origin, "content-type": "application/json" },
      body: JSON.stringify({ decision }),
    },
    env(),
  );

describe("交換の提案ページ", () => {
  it("3人の提案がある時、渡す品と受け取る品だけを示し、他の参加者の品は伏せること", async () => {
    // Arrange
    const { me, c } = await circle();

    // Act
    const page = await (await open(me.cookie)).text();

    // Assert
    expect(page).toContain("わたしのギター");
    expect(page).toContain("届く双眼鏡&lt;script&gt;");
    expect(page).toContain("3人でつなぐ交換");
    expect(page).not.toContain("秘密のケトル");
    expect(page).not.toContain(c.owner);
  });
  it("ログインしていない時、提案を示さずログインを求めること", async () => {
    // Arrange
    await circle();

    // Act
    const page = await (await open()).text();

    // Assert
    expect(page).toContain("ログイン");
    expect(page).not.toContain("わたしのギター");
  });
  it("全員が承認した時、最後の回答で交換が成立すること", async () => {
    // Arrange
    const { me, b, c, id } = await circle();

    // Act
    const statuses = [];
    for (const { cookie } of [b, c, me]) {
      statuses.push(await (await respond(id, cookie, "approve")).json());
    }

    // Assert
    expect(statuses).toEqual([
      { status: "pending" },
      { status: "pending" },
      { status: "accepted" },
    ]);
  });
  it.each([
    ["未ログイン", 401, async () => ({ cookie: "", origin: "https://localhost" })],
    ["参加していない人", 409, async () => ({ ...(await member()), origin: "https://localhost" })],
  ])("%sが回答した時、%dで拒否すること", async (_name, status, visitor) => {
    // Arrange
    const { id } = await circle();
    const { cookie, origin } = await visitor();

    // Act
    const response = await respond(id, cookie, "approve", origin);

    // Assert
    expect(response.status).toBe(status);
  });
  it("別のサイトから回答が送られた時、403で拒否して回答を記録しないこと", async () => {
    // Arrange
    const { me, id } = await circle();

    // Act
    const response = await respond(id, me.cookie, "approve", "https://evil.example");

    // Assert
    expect(response.status).toBe(403);
    const votes = await d1.db.prepare("SELECT count(decision) n FROM participants").first("n");
    expect(votes).toBe(0);
  });
  it("同じ提案に2回回答した時、2回目を拒否して理由を返すこと", async () => {
    // Arrange
    const { me, id } = await circle();
    await respond(id, me.cookie, "approve");

    // Act
    const response = await respond(id, me.cookie, "decline");

    // Assert
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      error: "この提案には回答済みです。回答は変更できません。",
    });
  });
});
