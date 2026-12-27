import type { Page } from "@playwright/test";
import { eightSeconds, expect, test } from "./world.ts";
import type { World } from "./world.ts";

const stillFrameSecond = 0.1;
const allowedSeconds = 5;
const longerThanAllowed = { timeout: 9000 };

const position = (page: Page) =>
  page.locator("[data-place=top] video").evaluate((el: HTMLVideoElement) => el.currentTime);

async function expectToStop(page: Page) {
  await expect
    .poll(async () => {
      const before = await position(page);
      await page.waitForTimeout(500);
      return (await position(page)) - before;
    }, longerThanAllowed)
    .toBe(0);
  expect(await position(page)).toBeLessThanOrEqual(stillFrameSecond + allowedSeconds);
}

async function filmedKettle(world: World) {
  await world.login();
  await world.item({ title: "文庫本" });
  await world.item({ title: "ケトル", owner: "b", filmed: await world.film(eightSeconds) });
}

test("動画の読み込みに5秒より長くかかった時、読み込めてから動き、5秒以内に止まること", async ({
  page,
  world,
  swipe,
}) => {
  await filmedKettle(world);
  await page.route("**/items/videos/**", async (route) => {
    await page.waitForTimeout(5500);
    await route.continue();
  });

  await swipe.open();

  await expect.poll(() => position(page), { timeout: 15_000 }).toBeGreaterThan(3);
  await expectToStop(page);
});

test("別の画面から戻った時、カードの動画が最初から動き、5秒以内に止まること", async ({
  page,
  world,
  swipe,
}) => {
  await filmedKettle(world);
  await swipe.open();
  await expect.poll(() => position(page), longerThanAllowed).toBeGreaterThan(3);
  const nav = page.getByRole("banner");
  await nav.getByRole("link", { name: "マッチ" }).click();
  await expect(page.getByRole("heading", { name: "マッチ", exact: true })).toBeVisible();

  await nav.getByRole("link", { name: "スワイプ" }).click();

  await expect.poll(() => position(page), longerThanAllowed).toBeLessThan(2);
  await expect.poll(() => position(page), longerThanAllowed).toBeGreaterThan(3);
  await expectToStop(page);
});

test("「視差効果を減らす」の時、カードの動画が動かないこと", async ({ page, world, swipe }) => {
  await filmedKettle(world);
  await page.emulateMedia({ reducedMotion: "reduce" });

  await swipe.open();

  await expect.poll(() => position(page)).toBeCloseTo(stillFrameSecond);
  await page.waitForTimeout(1500);
  expect(await position(page)).toBeCloseTo(stillFrameSecond);
});
