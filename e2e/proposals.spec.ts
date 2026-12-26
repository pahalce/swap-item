import type { Locator, Page } from "@playwright/test";
import { expect, me, test } from "./world.ts";
import type { World } from "./world.ts";

const slideOf = (page: Page) => page.getByRole("button", { name: /交換する$/u });

async function carry(page: Page, share: number) {
  const box = await slideOf(page).boundingBox();
  if (!box) {
    throw new Error("スライドがありません");
  }
  const [from, y] = [box.x + 36, box.y + 36];
  const travel = (box.width - 72) * share;
  await page.mouse.move(from, y);
  await page.mouse.down();
  for (let step = 1; step <= 12; step++) {
    await page.mouse.move(from + ((travel + 6) * step) / 12, y);
    await page.waitForTimeout(12);
  }
  await page.waitForTimeout(120);
  await page.mouse.up();
}

test("マッチに気づき、品をスライドして渡すと、交換が成立すること", async ({ page, world }) => {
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

  await test.step("メニューの件数から、相手が先に決めたマッチを開く", async () => {
    await page.goto(world.origin + "/items");
    await page.getByRole("link", { name: /マッチ.*あなたが決めるマッチ1件/u }).click();
    await page.getByRole("link", { name: /ケトル/u }).click();
    await expect(page.getByRole("heading", { name: "この交換でどうですか？" })).toBeVisible();
    await expect(page.getByText("決めるとすぐに成立します。").first()).toBeVisible();
    await page.waitForLoadState("networkidle");
  });

  await test.step("途中で離すと、何も決まらない", async () => {
    await carry(page, 0.6);
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(page.getByRole("heading", { name: "この交換でどうですか？" })).toBeVisible();
  });

  await test.step("端まで運んで離すと成立する", async () => {
    await carry(page, 1);
    await expect(page.getByRole("heading", { name: "交換が成立しました" })).toBeVisible();
    await expect(page.getByLabel(/あなたが決めるマッチ/u)).toBeHidden();
  });
});

test("押して決める時、確認を読む前の続けた押下では決まらないこと", async ({ page, world }) => {
  await world.login();
  const book = await world.item({ title: "文庫本" });
  const kettle = await world.item({ title: "ケトル", owner: "b" });
  const id = await world.proposal([
    { owner: me, give: book, receive: kettle },
    { owner: "b", give: kettle, receive: book },
  ]);
  await page.goto(`${world.origin}/items/proposals/${id}`);
  const dialog = page.getByRole("dialog", { name: "この交換に決めますか？" });

  await test.step("開いた直後の押下は、確認を閉じず何も送らない", async () => {
    await slideOf(page).dblclick();
    await expect(dialog).toBeVisible();
    await page.waitForTimeout(600);
    await dialog.getByRole("button", { name: "まだ考える" }).click();
    await expect(dialog).toBeHidden();
  });

  await test.step("キーボードで開き、読んでから決められる", async () => {
    await slideOf(page).focus();
    await page.keyboard.press("Enter");
    await expect(dialog).toContainText("取り消せません");
    await page.waitForTimeout(600);
    await dialog.getByRole("button", { name: "交換する" }).click();
    await expect(page.getByRole("heading", { name: "相手の返事待ちです" })).toBeVisible();
  });
});

test("返事を送れなかった時、品が手元に戻り、理由が分かり、もう一度送れること", async ({
  page,
  world,
}) => {
  await world.login();
  const book = await world.item({ title: "文庫本" });
  const kettle = await world.item({ title: "ケトル", owner: "b" });
  const id = await world.proposal([
    { owner: me, give: book, receive: kettle },
    { owner: "b", give: kettle, receive: book },
  ]);
  await page.goto(`${world.origin}/items/proposals/${id}`);
  await page.waitForLoadState("networkidle");
  await page.route("**/answer", (route) => route.abort(), { times: 1 });

  await carry(page, 1);
  await expect(page.getByText("送れませんでした。").first()).toBeVisible();

  await carry(page, 1);
  await expect(page.getByRole("heading", { name: "相手の返事待ちです" })).toBeVisible();
});

const uncovered = (text: Locator) =>
  text.evaluate((element) => {
    const { left, bottom } = element.getBoundingClientRect();
    return element.contains(document.elementFromPoint(left + 4, bottom - 4));
  });

test("相手が先に決めていて、名前と説明が長い時、動かさなくても渡す品の名前が読めること", async ({
  page,
  world,
}) => {
  await world.login();
  const book = await world.item({
    title: "とても長い名前の小説の文庫本をまとめたセット".repeat(2),
  });
  const kettle = await world.item({
    title: "とても長い名前のステンレスのケトル".repeat(3),
    owner: "b",
  });
  const id = await world.proposal(
    [
      { owner: me, give: book, receive: kettle },
      { owner: "b", give: kettle, receive: book },
    ],
    ["b"],
  );
  await page.goto(`${world.origin}/items/proposals/${id}`);
  await page.waitForLoadState("networkidle");
  const given = page.getByRole("heading", { name: /文庫本/u });

  expect(await uncovered(given)).toBe(true);

  await page.route("**/answer", (route) => route.abort(), { times: 1 });
  await carry(page, 1);
  await expect(page.getByText("送れませんでした。").first()).toBeVisible();
  expect(await uncovered(given)).toBe(true);
});

test("低い画面で、相手が先に決めている時も、動かさずに渡す品の名前が読めること", async ({
  page,
  world,
}) => {
  await page.setViewportSize({ width: 375, height: 553 });
  await world.login();
  const book = await world.item({ title: "文庫本" });
  const kettle = await world.item({ title: "ステンレスのケトル", owner: "b" });
  const id = await world.proposal(
    [
      { owner: me, give: book, receive: kettle },
      { owner: "b", give: kettle, receive: book },
    ],
    ["b"],
  );

  await page.goto(`${world.origin}/items/proposals/${id}`);
  await page.waitForLoadState("networkidle");

  expect(await uncovered(page.getByRole("heading", { name: "文庫本" }))).toBe(true);
});

test("交換をやめた時、終了したマッチとして後からも見られること", async ({ page, world }) => {
  await world.login();
  const book = await world.item({ title: "文庫本" });
  const kettle = await world.item({ title: "ケトル", owner: "b" });
  const id = await world.proposal([
    { owner: me, give: book, receive: kettle },
    { owner: "b", give: kettle, receive: book },
  ]);

  await page.goto(`${world.origin}/items/proposals/${id}`);
  await page.getByRole("button", { name: "交換しない" }).click();
  const dialog = page.getByRole("dialog", { name: "交換しないと決めますか？" });
  await expect(dialog).toContainText("取り消せません");
  await page.waitForTimeout(600);
  await dialog.getByRole("button", { name: "交換しない" }).click();
  await expect(page.getByRole("heading", { name: "交換しないと決めました" })).toBeVisible();

  await page.getByRole("main").getByRole("link", { name: "マッチ" }).click();
  await expect(page.getByText("終了したマッチ（1件）")).toBeVisible();
  await expect(page.getByRole("link", { name: /ケトル/u })).toBeVisible();
});

async function openMatch(
  page: Page,
  world: World,
  { photo = null, approved = [] }: { photo?: string | null; approved?: Array<string> } = {},
) {
  await world.login();
  const book = await world.item({ title: "文庫本" });
  const kettle = await world.item({ title: "ケトル", owner: "b", photo });
  const id = await world.proposal(
    [
      { owner: me, give: book, receive: kettle },
      { owner: "b", give: kettle, receive: book },
    ],
    approved,
  );
  await page.goto(`${world.origin}/items/proposals/${id}`);
  await page.waitForLoadState("networkidle");
  return id;
}

test("返事は届いたのに応答が途切れた時、届いた後の画面に進むこと", async ({ page, world }) => {
  await openMatch(page, world);
  await page.route("**/answer", async (route) => {
    await route.fetch();
    await route.abort();
  });

  await carry(page, 1);

  await expect(page.getByRole("heading", { name: "相手の返事待ちです" })).toBeVisible();
});

test("返事が届かない間に相手が先に決めた時、返事がまだ届いていないと分かること", async ({
  page,
  world,
}) => {
  const id = await openMatch(page, world);
  await page.route("**/answer", async (route) => {
    await world.approve(id, "b");
    await route.abort();
  });

  await carry(page, 1);

  await expect(
    page
      .getByText("相手が先に「交換する」と決めました。あなたの返事はまだ届いていません。")
      .first(),
  ).toBeVisible();
});

test("返事を待つ画面に戻ってきた時、終わったマッチの結果に変わること", async ({ page, world }) => {
  const id = await openMatch(page, world, { approved: [me] });
  await expect(page.getByRole("heading", { name: "相手の返事待ちです" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await world.cancel(id);

  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

  await expect(page.getByRole("heading", { name: "相手の返事待ちです" })).toBeHidden();
});

test("品の写真が読めない時、壊れた画像の代わりに頭文字が出ること", async ({ page, world }) => {
  await openMatch(page, world, { photo: "/seed/missing.jpg" });

  await expect(page.getByText("ケ", { exact: true }).first()).toBeVisible();
});
