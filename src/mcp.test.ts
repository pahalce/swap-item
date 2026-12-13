import { describe, it, expect, beforeEach } from "vite-plus/test";
import {
  array,
  boolean,
  object,
  optional,
  parse,
  record,
  safeParse,
  string,
  tuple,
  unknown,
} from "valibot";

import { setupTestD1 } from "../tests/d1.ts";
import app from "./index.ts";
import { services } from "./composition.ts";

const d1 = setupTestD1();
beforeEach(async () => {
  for (const user of ["a", "b", "c", "d"]) {
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(user.repeat(64)));
    await d1.db
      .prepare("INSERT INTO invitations VALUES (?,?)")
      .bind(new Uint8Array(hash).toHex(), user)
      .run();
  }
});

function rpc(user: string, method: string, params: unknown) {
  return app.request(
    "/mcp",
    {
      method: "POST",
      headers: {
        Authorization: "Bearer " + user.repeat(64),
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    },
    { DB: d1.db },
  );
}
async function call(user: string, name: string, args: unknown = {}) {
  const res = await rpc(user, "tools/call", { name, arguments: args });
  const data = await res.json();
  const result = safeParse(
    object({
      result: object({
        content: tuple([object({ text: string() })]),
        isError: optional(boolean()),
      }),
    }),
    data,
  );
  if (!result.success) {
    throw new Error(JSON.stringify(data));
  }
  if (result.output.result.isError) {
    return "error";
  }
  return JSON.parse(result.output.result.content[0].text) as unknown;
}
async function list(user: string, description: string, want: string) {
  const { id } = parse(
    object({ id: string() }),
    await call(user, "register_item", { description, tags: [description] }),
  );
  await call(user, "set_conditions", { itemId: id, alternatives: [[want]] });
  return id;
}
async function proposal(user: string) {
  return parse(array(object({ id: string() })), await call(user, "list_proposals"))[0]?.id;
}
function vote(user: string, proposalId: string | undefined, decision = "approve") {
  return call(user, "respond_to_proposal", { proposalId, decision });
}

describe("交換基盤", () => {
  it("未招待の利用者が接続した時、認証を拒否すること", async () => {
    // Arrange
    const user = "e";

    // Act
    const res = await rpc(user, "tools/list", {});

    // Assert
    expect(res.status).toBe(401);
  });
  it("3人の希望が循環する時、各自に理由付きで提案し最後の承認で成立すること", async () => {
    // Arrange
    await list("a", "本", "時計");
    await list("b", "時計", "靴");
    await list("c", "靴", "本");

    // Act
    await services(d1.db).findExchanges();
    await services(d1.db).findExchanges();
    const info = await call("a", "list_proposals");
    const id = await proposal("b");
    const first = await vote("a", id);
    const second = await vote("b", id);
    const last = await vote("c", id);

    // Assert
    expect(info).toMatchObject([
      {
        id,
        size: 3,
        give: { description: "本" },
        receive: { description: "時計" },
        reason: expect.stringContaining("時計"),
      },
    ]);
    expect(first).toEqual({ status: "pending" });
    expect(second).toEqual({ status: "pending" });
    expect(last).toEqual({ status: "accepted" });
    expect(await call("a", "list_items")).toMatchObject([{ exchanged: true }]);
  });

  it("別の利用者が品物や提案のIDを指定した時、閲覧も変更もできないこと", async () => {
    // Arrange
    const itemId = await list("a", "本", "時計");
    await list("b", "時計", "本");
    await services(d1.db).findExchanges();
    const id = await proposal("a");

    // Act
    const edit = await call("c", "set_conditions", { itemId, alternatives: [["靴"]] });
    const decision = await vote("c", id);

    // Assert
    expect(edit).toBe("error");
    expect(decision).toBe("error");
    expect(await call("c", "list_items")).toEqual([]);
    expect(await call("c", "list_proposals")).toEqual([]);
    expect(await call("a", "list_proposals")).toMatchObject([{ status: "pending" }]);
  });

  it("直接交換を一人が辞退した時、回答を上書きできず再探索でも同じ提案が届かないこと", async () => {
    // Arrange
    await list("a", "本", "時計");
    await list("b", "時計", "本");
    await services(d1.db).findExchanges();
    const id = await proposal("a");
    await vote("a", id);

    // Act
    const change = await vote("a", id, "decline");
    const decline = await vote("b", id, "decline");
    await services(d1.db).findExchanges();

    // Assert
    expect(change).toBe("error");
    expect(decline).toEqual({ status: "declined" });
    expect(await call("b", "list_proposals")).toMatchObject([
      { status: "declined", decision: "decline" },
    ]);
    expect(await call("a", "list_items")).toMatchObject([{ exchanged: false }]);
  });

  it("同じ提案に全員が同時に承認した時、回答を失わずに成立すること", async () => {
    // Arrange
    await list("a", "本", "時計");
    await list("b", "時計", "靴");
    await list("c", "靴", "本");
    await services(d1.db).findExchanges();
    const id = await proposal("a");

    // Act
    const results = await Promise.all(["a", "b", "c"].map((user) => vote(user, id)));

    // Assert
    expect(results).not.toContain("error");
    expect(await call("a", "list_proposals")).toMatchObject([{ status: "accepted" }]);
  });

  it("同じ品の複数の提案に同時に最終承認が届いた時、一件だけ成立すること", async () => {
    // Arrange
    await list("a", "本", "時計");
    await list("b", "時計", "本");
    await list("c", "時計", "本");
    await services(d1.db).findExchanges();
    const b = await proposal("b");
    const c = await proposal("c");
    await vote("a", b);
    await vote("a", c);

    // Act
    const results = await Promise.all([vote("b", b), vote("c", c)]);

    // Assert
    expect(results).toContainEqual({ status: "accepted" });
    expect(results).toContain("error");
    expect(await call("a", "list_proposals")).toEqual(
      expect.arrayContaining([expect.objectContaining({ status: "cancelled" })]),
    );
  });

  it("希望条件を変更した時、以前の提案が無効になり新しい条件だけで照合すること", async () => {
    // Arrange
    const itemId = await list("a", "本", "時計");
    await list("b", "時計", "本");
    await services(d1.db).findExchanges();
    const id = await proposal("a");
    await vote("b", id);

    // Act
    await call("a", "set_conditions", { itemId, alternatives: [["時計", "美品"], ["靴"]] });
    await services(d1.db).findExchanges();

    // Assert
    expect(await vote("a", id)).toBe("error");
    expect(await call("a", "list_proposals")).toMatchObject([{ status: "cancelled" }]);
  });

  it("写真だけの品が希望の第二候補に一致する時、正規化したタグで照合されること", async () => {
    // Arrange
    const photo = "https://example.org/item.jpg";
    const { id } = parse(
      object({ id: string() }),
      await call("a", "register_item", { photo, tags: ["ＣＤ", "美品"] }),
    );
    await call("a", "set_conditions", { itemId: id, alternatives: [["本"]] });
    const itemId = await list("b", "本", "時計");

    // Act
    await call("b", "set_conditions", { itemId, alternatives: [["時計"], ["cd", "美品"]] });
    await services(d1.db).findExchanges();

    // Assert
    expect(await call("b", "list_proposals")).toMatchObject([{ size: 2, receive: { photo } }]);
  });

  it("同じ所有者が二度参加する循環しかない時、提案しないこと", async () => {
    // Arrange
    await list("a", "本", "時計");
    await list("b", "時計", "靴");
    await list("a", "靴", "本");

    // Act
    await services(d1.db).findExchanges();

    // Assert
    expect(await call("a", "list_proposals")).toEqual([]);
  });

  it("同じ利用者の別の招待キーで接続した時、HTTPで登録した品をMCPから確認できること", async () => {
    // Arrange
    const key = "f".repeat(64);
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
    await d1.db
      .prepare("INSERT INTO invitations VALUES (?,?)")
      .bind(new Uint8Array(hash).toHex(), "a")
      .run();

    // Act
    const registered = await app.request(
      "/api/register_item",
      {
        method: "POST",
        headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
        body: JSON.stringify({ description: "本", tags: ["本"] }),
      },
      { DB: d1.db },
    );
    const inventory = await call("a", "list_items");

    // Assert
    expect(registered.status).toBe(200);
    expect(inventory).toMatchObject([{ description: "本" }]);
  });

  it("専用URLでMCPツールを取得した時、HTTP APIと同じ5操作を利用できること", async () => {
    // Arrange
    const names = [
      "register_item",
      "list_items",
      "set_conditions",
      "list_proposals",
      "respond_to_proposal",
    ];

    // Act
    const res = await app.request(
      "/mcp/" + "a".repeat(64),
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
      },
      { DB: d1.db },
    );
    const spec = await app.request("/openapi.json");

    // Assert
    const { result } = parse(
      object({ result: object({ tools: array(object({ name: string() })) }) }),
      await res.json(),
    );
    expect(result.tools.map((tool) => tool.name).sort()).toEqual([...names].sort());
    const paths = parse(object({ paths: record(string(), unknown()) }), await spec.json()).paths;
    expect(Object.keys(paths).sort()).toEqual(names.map((name) => "/api/" + name).sort());
  });

  it.each([
    { tags: ["本"] },
    { description: "本", tags: [] },
    { photo: "file:///private", tags: ["本"] },
    { description: "本", tags: ["本"], owner: "b" },
  ])("登録内容が不正な時、品を保存しないこと（%j）", async (input) => {
    // Arrange
    const user = "a";

    // Act
    const result = await call(user, "register_item", input);

    // Assert
    expect(result).toBe("error");
    expect(await call(user, "list_items")).toEqual([]);
  });
});
