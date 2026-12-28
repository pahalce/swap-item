import { parse } from "valibot";
import { describe, expect, it } from "vite-plus/test";
import app from "../tests/app.ts";
import { setupTestD1 } from "../tests/d1.ts";
import { origin } from "../tests/google.ts";
import { setupMembers } from "../tests/members.ts";
import { callTool } from "../tests/oauth.ts";
import { storeItem } from "../tests/stored-item.ts";
import type { StoredState } from "../tests/stored-item.ts";
import { itemData } from "../web/contract.ts";

const d1 = setupTestD1();
const { env, member: signUp } = setupMembers(d1);

async function member() {
  const { owner, cookie, token } = await signUp();
  const call = (name: string, input: object) => callTool(env(), token, name, input);
  return {
    owner,
    call,
    add: (title: string, state: StoredState = "listed", createdAt = 0) =>
      storeItem(d1.db, { owner, title, tags: [title], state, createdAt }),
    async want(itemId: string, targetId: string) {
      await call("register_interest", { itemId, targetId });
    },
    async relationTo(id: string) {
      const response = await app.request(
        `${origin}/items/${id}.json`,
        { headers: { cookie } },
        env(),
      );
      const { opened } = parse(itemData, await response.json());
      return opened && opened.relation;
    },
    async answer(targetId: string, decision: "approve" | "decline") {
      const proposal = await d1.db
        .prepare("SELECT proposal FROM participants WHERE owner=? AND receive=?")
        .bind(owner, targetId)
        .first("proposal");
      await call("respond_to_proposal", { proposalId: proposal, decision });
    },
  };
}

async function facing() {
  const [me, someone] = [await member(), await member()];
  const mine = await me.add("本");
  const camera = await someone.add("カメラ");
  return { me, someone, mine, camera };
}
type Facing = Awaited<ReturnType<typeof facing>>;

async function match({ me, someone, mine, camera }: Facing) {
  await someone.want(camera, mine);
  await me.want(mine, camera);
}
async function bothAnswer(pair: Facing, theirs: "approve" | "decline") {
  await match(pair);
  await pair.someone.answer(pair.mine, theirs);
}

describe("本人と、開いた品との関係", () => {
  it.each<{ name: string; arrange: (pair: Facing) => Promise<void>; standing: object }>([
    {
      name: "どちらも「ほしい」に入れていない",
      arrange: async () => undefined,
      standing: { stage: "open", wantsYours: false },
    },
    {
      name: "相手だけが本人の品を「ほしい」に入れている",
      arrange: ({ someone, mine, camera }) => someone.want(camera, mine),
      standing: { stage: "open", wantsYours: true },
    },
    {
      name: "本人だけが「ほしい」に入れている",
      arrange: ({ me, mine, camera }) => me.want(mine, camera),
      standing: { stage: "liked" },
    },
    {
      name: "マッチして、本人がまだ決めていない",
      arrange: match,
      standing: { stage: "matched", proposalId: expect.any(String), answered: false },
    },
    {
      name: "マッチして、本人だけが「交換する」と決めた",
      arrange: async (pair) => {
        await match(pair);
        await pair.me.answer(pair.camera, "approve");
      },
      standing: { stage: "matched", proposalId: expect.any(String), answered: true },
    },
    {
      name: "相手が「交換しない」と決めた",
      arrange: (pair) => bothAnswer(pair, "decline"),
      standing: { stage: "declined" },
    },
    {
      name: "「交換しない」で終わった後、「ほしい」から外した",
      arrange: async (pair) => {
        await bothAnswer(pair, "decline");
        await pair.me.call("remove_interest", { itemId: pair.mine, targetId: pair.camera });
      },
      standing: { stage: "declined" },
    },
    {
      name: "マッチした後、相手が「ほしい」から外した",
      arrange: async (pair) => {
        await match(pair);
        await pair.someone.call("remove_interest", { itemId: pair.camera, targetId: pair.mine });
      },
      standing: { stage: "liked" },
    },
  ])("$name 時、その状態だけが届くこと", async ({ arrange, standing }) => {
    const pair = await facing();
    await arrange(pair);

    const relation = await pair.me.relationTo(pair.camera);

    expect(relation).toMatchObject({ kind: "dealable", offers: [{ id: pair.mine, standing }] });
  });

  it("2人とも「交換する」と決めた時、ほかに渡せる品があっても、交換が成立したと届くこと", async () => {
    const pair = await facing();
    await pair.me.add("ゲーム");
    await bothAnswer(pair, "approve");
    await pair.me.answer(pair.camera, "approve");

    const relation = await pair.me.relationTo(pair.camera);

    expect(relation).toEqual({ kind: "exchanged", proposalId: expect.any(String) });
  });

  it("自分の品を開いた時、ほかに渡せる品があっても、自分の品だと届くこと", async () => {
    const { me, mine } = await facing();
    await me.add("ゲーム");

    const relation = await me.relationTo(mine);

    expect(relation).toEqual({ kind: "mine" });
  });

  it.each<{ name: string; states: Array<StoredState>; unpublished: boolean }>([
    { name: "品がない", states: [], unpublished: false },
    { name: "交換済みの品だけがある", states: ["exchanged"], unpublished: false },
    { name: "非公開の品がある", states: ["exchanged", "private"], unpublished: true },
  ])(
    "公開中の品がなく、$name 時、渡せる品がないことと、公開すれば渡せるかが届くこと",
    async ({ states, unpublished }) => {
      const [me, someone] = [await member(), await member()];
      const camera = await someone.add("カメラ");
      for (const state of states) {
        await me.add("本", state);
      }

      const relation = await me.relationTo(camera);

      expect(relation).toEqual({ kind: "nothing_to_give", unpublished });
    },
  );

  it("渡せる品が複数ある時、話が進んでいる品から並び、もうマッチしない品が最後になること", async () => {
    const [me, someone] = [await member(), await member()];
    const camera = await someone.add("カメラ");
    const declined = await me.add("断られた品", "listed", 0);
    const open = await me.add("まだの品", "listed", 1);
    const wanted = await me.add("ほしいと思われている品", "listed", 2);
    const liked = await me.add("ほしいに入れた品", "listed", 3);
    const matched = await me.add("マッチした品", "listed", 4);
    await match({ me, someone, mine: declined, camera });
    await someone.answer(declined, "decline");
    await someone.want(camera, wanted);
    await me.want(liked, camera);
    await match({ me, someone, mine: matched, camera });
    await me.add("非公開の品", "private");

    const relation = await me.relationTo(camera);

    expect(relation).toMatchObject({
      kind: "dealable",
      offers: [matched, liked, wanted, open, declined].map((id) => ({ id })),
    });
  });

  it("ログインしていない時、401を返すこと", async () => {
    const response = await app.request(origin + "/items/x.json", {}, env());

    expect(response.status).toBe(401);
  });
});
