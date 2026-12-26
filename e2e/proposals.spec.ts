import { expect, me, test } from "./world.ts";

test("届いた提案に気づき、動画と理由を見て承認し、交換が成立すること", async ({ page, world }) => {
  await world.login();
  const book = await world.item({ title: "文庫本" });
  const kettle = await world.item({ title: "ケトル", owner: "b" });
  await world.proposal(
    [
      { owner: me, give: book, receive: kettle },
      { owner: "b", give: kettle, receive: book },
    ],
    ["b"],
  );

  await page.goto(world.origin + "/items");
  await page.getByRole("link", { name: /提案.*返事待ち1件/u }).click();
  await page.getByRole("link", { name: /ケトル/u }).click();
  await expect(page.getByRole("heading", { name: "この交換でどうですか？" })).toBeVisible();

  // 押し間違いでは送られない。
  await page.getByRole("button", { name: "承認する" }).click();
  const dialog = page.getByRole("dialog", { name: "この交換を承認しますか？" });
  await expect(dialog).toContainText("取り消せません");
  await dialog.getByRole("button", { name: "戻る" }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole("button", { name: "承認する" }).click();
  await dialog.getByRole("button", { name: "承認する" }).click();

  await expect(page.getByRole("heading", { name: "交換が成立しました" })).toBeVisible();
  await expect(page.getByLabel(/返事待ち/u)).toBeHidden();
});

test("提案を見送った時、終了した提案として後からも見られること", async ({ page, world }) => {
  await world.login();
  const book = await world.item({ title: "文庫本" });
  const kettle = await world.item({ title: "ケトル", owner: "b" });
  const id = await world.proposal([
    { owner: me, give: book, receive: kettle },
    { owner: "b", give: kettle, receive: book },
  ]);

  await page.goto(`${world.origin}/items/proposals/${id}`);
  await page.getByRole("button", { name: "見送る" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "見送る" }).click();
  await expect(page.getByRole("heading", { name: "この提案を見送りました" })).toBeVisible();

  await page.getByRole("link", { name: "提案の一覧" }).click();
  await page.getByText("終了した提案（1件）").click();
  await expect(page.getByRole("link", { name: /ケトル/u })).toBeVisible();
});
