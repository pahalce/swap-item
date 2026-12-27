import { parse } from "valibot";
import { it, expect } from "vite-plus/test";
import { setupTestD1 } from "../../../../tests/d1.ts";
import { privateItem } from "../../../../tests/items.ts";
import { storeItem } from "../../../../tests/stored-item.ts";
import { digest, ownerId } from "../../../modules/shared/domain.ts";
import { d1Items } from "./items.ts";

const d1 = setupTestD1();

async function confirmedCapture(videoId: string, owner: string) {
  const gate = {
    capture: parse(digest, "capture-" + videoId),
    approval: parse(digest, "approval-" + videoId),
  };
  await d1.db.batch([
    d1.db
      .prepare("INSERT INTO item_captures(digest,owner,draft,expires_at) VALUES (?,?,'{}',1)")
      .bind(gate.capture, owner),
    d1.db
      .prepare("INSERT INTO pending_videos(capture,id,approval) VALUES (?,?,?)")
      .bind(gate.capture, videoId, gate.approval),
  ]);
  return gate;
}

it("未交換の品が19件の時、同時登録しても本人の品は20件までに収まること", async () => {
  const items = d1Items(d1.client);
  const add = async (id: string, owner = "a") =>
    items.add(privateItem(id, owner), await confirmedCapture(id, owner));
  for (let i = 0; i < 19; i++) {
    await storeItem(d1.db, { owner: "a", tags: ["本"] });
  }

  const results = await Promise.all([add("x"), add("y")]);
  const other = await add("z", "b");

  expect(results.toSorted()).toEqual(["added", "limit_reached"]);
  expect(await items.inventory(parse(ownerId, "a"))).toHaveLength(20);
  expect(other).toBe("added");
});
