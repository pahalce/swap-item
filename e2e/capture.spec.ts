import type { Page } from "@playwright/test";
import { expect, headerOnlyVideo, redThenBlue, test } from "./world.ts";

const startLoadingVideoOnPress = (page: Page) =>
  page.addInitScript(() => {
    const source = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "src");
    Object.defineProperty(HTMLMediaElement.prototype, "src", {
      ...source,
      set(url: string) {
        addEventListener("mousedown", () => source?.set?.call(this, url), { once: true });
      },
    });
  });

const chooseVideoOfSize = (page: Page, bytes: number) =>
  page.locator("input[type=file]").evaluate((input: HTMLInputElement, bytes) => {
    const chosen = new DataTransfer();
    chosen.items.add(new File([new Uint8Array(bytes)], "film.mp4", { type: "video/mp4" }));
    input.files = chosen.files;
    input.dispatchEvent(new Event("change"));
  }, bytes);

test("AIから届いたリンクで動画を選び、確かめて送り、チャットへ戻るよう案内されること", async ({
  page,
  world,
}) => {
  const link = await world.captureLink();
  await page.goto(link);
  await expect(page.getByRole("button", { name: "端末のカメラで撮る" })).toBeVisible();
  await expect(page.getByRole("link", { name: "スワイプ" })).toBeHidden();

  await page.locator("input[type=file]").setInputFiles(headerOnlyVideo);
  await expect(page.getByRole("heading", { name: "この動画で送りますか？" })).toBeVisible();
  expect(await world.uploadedVideos()).toBe(0);
  await page.getByRole("button", { name: "送る" }).click();

  await expect(page.getByRole("heading", { name: "撮影できました" })).toBeVisible();
  expect(await world.uploadedVideos()).toBe(1);
  await page.goto(link);
  await expect(page.getByText("撮影済みです")).toBeVisible();
});

test("動画ではないファイルを送った時、理由が示され、撮り直して送れること", async ({
  page,
  world,
}) => {
  await page.goto(await world.captureLink());
  await page
    .locator("input[type=file]")
    .setInputFiles({ ...headerOnlyVideo, buffer: Buffer.from("not a video") });
  await page.getByRole("button", { name: "送る" }).click();
  await expect(page.getByRole("status")).toContainText("映像トラックを確認できませんでした");

  await page.getByRole("button", { name: "撮り直す" }).click();
  await expect(page.getByRole("button", { name: "端末のカメラで撮る" })).toBeVisible();
  await page.locator("input[type=file]").setInputFiles(headerOnlyVideo);
  await page.getByRole("button", { name: "送る" }).click();

  await expect(page.getByRole("heading", { name: "撮影できました" })).toBeVisible();
});

test("「送る」を押している間に動画の大きさが分かった時、指を離すと送られること", async ({
  page,
  world,
}) => {
  await startLoadingVideoOnPress(page);
  await page.goto(await world.captureLink());
  await expect(page.getByRole("button", { name: "端末のカメラで撮る" })).toBeVisible();
  await page.locator("input[type=file]").setInputFiles(redThenBlue);
  await page.getByRole("button", { name: "送る" }).hover();

  await page.mouse.down();
  await expect(page.locator("video")).toHaveJSProperty("videoWidth", 320);
  await page.mouse.up();

  await expect(page.getByRole("heading", { name: "撮影できました" })).toBeVisible();
  expect(await world.uploadedVideos()).toBe(1);
});

test("空の動画を選んだ時、記録できなかったことが示され、送れないこと", async ({ page, world }) => {
  await page.goto(await world.captureLink());
  await expect(page.getByRole("button", { name: "端末のカメラで撮る" })).toBeVisible();

  await page
    .locator("input[type=file]")
    .setInputFiles({ ...headerOnlyVideo, buffer: Buffer.alloc(0) });

  await expect(page.getByRole("status")).toContainText("動画を記録できませんでした");
  await expect(page.getByRole("button", { name: "撮り直す" })).toBeVisible();
  await expect(page.getByRole("button", { name: "送る" })).toBeHidden();
});

test("80 MBを超える動画を選んだ時、長すぎることが示され、送れないこと", async ({ page, world }) => {
  await page.goto(await world.captureLink());
  await expect(page.getByRole("button", { name: "端末のカメラで撮る" })).toBeVisible();

  await chooseVideoOfSize(page, 80_000_001);

  await expect(page.getByRole("status")).toContainText("動画が長すぎます");
  await expect(page.getByRole("button", { name: "撮り直す" })).toBeVisible();
  await expect(page.getByRole("button", { name: "送る" })).toBeHidden();
});

test("ページを開いた後にリンクの期限が切れた時、送ると、使えないリンクだと示されること", async ({
  page,
  world,
}) => {
  await page.goto(await world.captureLink());
  await expect(page.getByRole("button", { name: "端末のカメラで撮る" })).toBeVisible();
  await page.locator("input[type=file]").setInputFiles(headerOnlyVideo);
  await world.expireCaptureLinks();

  await page.getByRole("button", { name: "送る" }).click();

  await expect(page.getByRole("status")).toContainText("このリンクは使えません");
  expect(await world.uploadedVideos()).toBe(0);
});
