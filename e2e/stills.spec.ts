import type { Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { expect, me, test } from "./world.ts";

const redThenBlue = {
  name: "film.webm",
  mimeType: "video/webm",
  buffer: readFileSync(new URL("red-then-blue.webm", import.meta.url)),
};
const unplayable = {
  name: "film.mp4",
  mimeType: "video/mp4",
  buffer: Buffer.from("\0\0\0\u0018ftypisom00000000moovtrakmdiahdlr00000000vide"),
};

const middleColor = (page: Page, src: string) =>
  page.evaluate(async (path) => {
    const image = new Image();
    image.src = path;
    await image.decode();
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [image.width, image.height];
    const context = canvas.getContext("2d");
    context?.drawImage(image, 0, 0);
    const [red = 0, , blue = 0] =
      context?.getImageData(image.width / 2, image.height / 2, 1, 1).data ?? [];
    const color = red > 200 ? "red" : blue > 200 ? "blue" : "other";
    return { width: image.width, height: image.height, color };
  }, src);

const undrawn = (page: Page) =>
  page.evaluate(() => [...document.images].filter(({ naturalWidth }) => naturalWidth === 0).length);

test("動画を撮って送った時、冒頭の場面が静止画になり、マッチを決めるまで小さな枠に出ること", async ({
  page,
  world,
  swipe,
}) => {
  await world.login();
  const book = await world.film(redThenBlue);
  const kettle = await world.film(redThenBlue);
  expect([book.still, kettle.still]).toEqual([true, true]);
  await world.item({ title: "文庫本", filmed: book });
  await world.item({ title: "ケトル", owner: "b", filmed: kettle });
  await world.like(kettle.id, book.id);

  await test.step("静止画は、動画の冒頭の場面を同じ縦横比で写す", async () => {
    await page.goto(world.origin + "/items");
    expect(await middleColor(page, `/items/photos/${kettle.id}`)).toEqual({
      width: 320,
      height: 240,
      color: "red",
    });
  });

  await test.step("スワイプでは、カードだけが動画で、渡す品とマッチは静止画になる", async () => {
    await swipe.open();
    await expect(page.locator("video")).toHaveCount(1);
    await swipe.throwCard(170);
    const match = page.getByRole("dialog", { name: "マッチしました" });
    await expect(match.locator("img")).toHaveCount(2);
    await expect(match.locator("video")).toHaveCount(0);
  });

  await test.step("決める画面では、大きな表示だけが動画になる", async () => {
    await page.waitForTimeout(600);
    await page.getByRole("link", { name: "交換するか決める" }).click();
    await expect(page.getByRole("heading", { name: "この交換でどうですか？" })).toBeVisible();
    await expect(page.locator("video")).toHaveCount(1);
    await expect(page.getByLabel("ケトルの動画")).toBeVisible();
    await expect.poll(() => undrawn(page)).toBe(0);
  });

  await test.step("マッチの一覧は、静止画だけになる", async () => {
    await page.getByRole("main").getByRole("link", { name: "マッチ" }).click();
    await expect(page.getByRole("link", { name: /ケトル/u })).toBeVisible();
    await expect(page.locator("video")).toHaveCount(0);
    await expect.poll(() => undrawn(page)).toBe(0);
  });
});

test("静止画のある品を一覧で見た時、動画は読み込まれず、再生すると読み込んで再生されること", async ({
  page,
  world,
}) => {
  await world.login();
  await world.item({ title: "文庫本", filmed: await world.film(redThenBlue) });
  const videoRequests: Array<string> = [];
  page.on("request", (request) => {
    if (request.url().includes("/items/videos/")) {
      videoRequests.push(request.url());
    }
  });
  const video = page.getByLabel("文庫本の動画");

  await page.goto(world.origin + "/items", { waitUntil: "networkidle" });

  expect(videoRequests).toEqual([]);

  await video.evaluate((element: HTMLVideoElement) => {
    element.muted = true;
    return element.play();
  });

  await expect
    .poll(() => video.evaluate((element: HTMLVideoElement) => element.currentTime))
    .toBeGreaterThan(0);
  expect(videoRequests).not.toEqual([]);
});

test("ブラウザで再生できない動画を送った時、静止画なしで受け付け、品を今までどおり見られること", async ({
  page,
  world,
}) => {
  await world.login();

  const filmed = await world.film(unplayable);

  expect(filmed.still).toBe(false);
  const book = await world.item({ title: "文庫本", filmed });
  const kettle = await world.item({ title: "ケトル", owner: "b", photo: "/seed/kettle.jpg" });
  const id = await world.proposal([
    { owner: me, give: book, receive: kettle },
    { owner: "b", give: kettle, receive: book },
  ]);
  await page.goto(`${world.origin}/items/proposals/${id}`);
  await expect(page.locator("[data-give]")).toHaveText("文");
});

test("静止画を見た後でログアウトした時、端末に残った静止画も見られなくなること", async ({
  page,
  world,
}) => {
  await world.login();
  const filmed = await world.film(redThenBlue);
  await page.goto(world.origin + "/account");
  const look = () =>
    page.evaluate(async (path) => (await fetch(path)).status, `/items/photos/${filmed.id}`);
  await world.item({ title: "文庫本", filmed });
  expect(await look()).toBe(200);

  await page.getByRole("button", { name: "ログアウト" }).click();
  await expect(page.getByRole("link", { name: "Googleでログイン" })).toBeVisible();

  expect(await look()).toBe(404);
});
