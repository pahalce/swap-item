import { expect, it } from "vite-plus/test";
import { setupTestD1 } from "../../../../tests/d1.ts";
import { d1OauthRecords } from "./oauth.ts";

const d1 = setupTestD1();

it("記録が一度に返す件数を超える時、続きから重複も漏れもなく読めること", async () => {
  const records = d1OauthRecords(d1.client, () => 0);
  for (const key of ["grant:1", "grant:2", "grant:3", "token:1"]) {
    await records.put(key, "{}");
  }

  const first = await records.list({ prefix: "grant:", limit: 2 });
  const rest = await records.list({ prefix: "grant:", limit: 2, cursor: first.cursor ?? "" });

  expect(first.keys.map(({ name }) => name)).toEqual(["grant:1", "grant:2"]);
  expect(first.list_complete).toBe(false);
  expect(rest.keys.map(({ name }) => name)).toEqual(["grant:3"]);
  expect(rest.list_complete).toBe(true);
});

it("記録の期限が過ぎた時、掃除の前でも読めないこと", async () => {
  let now = 0;
  const records = d1OauthRecords(d1.client, () => now);
  await records.put("token:1", "有効", { expirationTtl: 60 });
  const before = await records.get("token:1");
  now = 60_000;

  const after = await records.get("token:1");
  const { keys } = await records.list({ prefix: "token:" });

  expect(before).toBe("有効");
  expect(after).toBeNull();
  expect(keys).toEqual([]);
});
