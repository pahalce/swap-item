import type { Locator, Page } from "@playwright/test";
import { expect, matchesAndLikes, test } from "./world.ts";

const doubledText = "--blink-settings=defaultFontSize=32";
const narrowPhone = { width: 320, height: 568 };

test.skip(
  ({ browserName }) => browserName !== "chromium",
  "標準の文字サイズはChromiumだけで変えられる",
);
test.use({ viewport: narrowPhone, isMobile: true, launchOptions: { args: [doubledText] } });

const fontSizeOf = (text: Locator) =>
  text.evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize));
const pageWidth = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth);

test("ブラウザの文字を2倍にした時、スワイプの操作が1画面に残り、そのまま選べること", async ({
  page,
  world,
  swipe,
}) => {
  await world.login();
  const book = await world.item({ title: "文庫本" });
  await world.like(await world.item({ title: "ケトル", owner: "b" }), book);
  await swipe.open();

  await test.step("説明が2倍の大きさで表示され、横にはみ出さない", async () => {
    await expect(swipe.title()).toHaveText("ケトル");
    expect(await fontSizeOf(swipe.top.getByText("ケトルの説明"))).toBe(28);
    expect(await pageWidth(page)).toBe(narrowPhone.width);
  });

  await test.step("すべての操作が画面の中にある", async () => {
    for (const name of ["戻す", "見送る", "ほしい", "詳細"]) {
      await expect(page.getByRole("button", { name, exact: true })).toBeInViewport({ ratio: 1 });
    }
  });

  await test.step("詳細を開いても、返事のボタンが画面の中にある", async () => {
    await page.getByRole("button", { name: "詳細" }).click();
    const sheet = page.getByRole("dialog", { name: "ケトル" });
    await expect(sheet.getByRole("button", { name: "見送る" })).toBeInViewport({ ratio: 1 });
    await page.waitForTimeout(600);
    await sheet.getByRole("button", { name: "ほしい" }).click();
    await expect.poll(() => world.likes()).toEqual(["ケトル"]);
  });
});

test.describe("操作が1画面に収まらない高さの時", () => {
  test.use({ viewport: { width: 320, height: 480 }, hasTouch: true });

  test("ブラウザの文字を2倍にしても、カードの上から縦にスクロールして操作を出せること", async ({
    page,
    world,
    swipe,
  }) => {
    await world.login();
    await world.item({ title: "文庫本" });
    await world.item({ title: "ケトル", owner: "b" });
    await swipe.open();
    const like = page.getByRole("button", { name: "ほしい", exact: true });
    await expect(like).not.toBeInViewport({ ratio: 1 });

    await swipe.scrollFromCard(80);

    await expect(like).toBeInViewport({ ratio: 1 });
  });
});

test("ブラウザの文字を2倍にし、未決のマッチと「ほしい」がどちらも2桁の時、ナビと「ほしい」が欠けないこと", async ({
  world,
  swipe,
}) => {
  const counts = { unanswered: 88, likes: 38 };
  await world.login();
  await matchesAndLikes(world, counts);

  await swipe.open();

  await swipe.expectWholeHeader(counts);
});

test("ブラウザの文字を2倍にした時、注意書きを読んでからマッチを決められること", async ({
  page,
  world,
}) => {
  await world.login();
  const book = await world.item({ title: "文庫本" });
  const kettle = await world.item({ title: "ケトル", owner: "b" });
  const id = await world.match(book, kettle);
  await page.goto(`${world.origin}/items/proposals/${id}`);
  const approve = page.getByRole("button", { name: /交換する$/u });
  const final = page.getByLabel("返事").getByText("一度決めると取り消せません。").first();

  await test.step("注意書きが2倍の大きさで表示され、横にはみ出さない", async () => {
    expect(await fontSizeOf(final)).toBe(26);
    expect(await pageWidth(page)).toBe(narrowPhone.width);
  });

  await test.step("決める操作まで進むと、注意書きも同じ画面にある", async () => {
    await expect(approve).not.toBeInViewport();
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await expect(approve).toBeInViewport({ ratio: 1 });
    await expect(final).toBeInViewport({ ratio: 1 });
  });

  await test.step("確認の画面から決められる", async () => {
    await approve.click();
    await page.waitForTimeout(600);
    await page.getByRole("dialog").getByRole("button", { name: "交換する" }).click();
    await expect(page.getByRole("heading", { name: "相手の返事待ちです" })).toBeVisible();
  });
});
