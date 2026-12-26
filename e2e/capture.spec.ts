import type { Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { videoBytes } from "../tests/video-bytes.ts";
import { expect, test } from "./world.ts";

const clip = { name: "clip.mp4", mimeType: "video/mp4", buffer: Buffer.from(videoBytes) };
const playable = {
  name: "film.webm",
  mimeType: "video/webm",
  buffer: readFileSync(new URL("red-then-blue.webm", import.meta.url)),
};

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

test("AIから届いたリンクで動画を選び、確かめて送り、チャットへ戻るよう案内されること", async ({
  page,
  world,
}) => {
  const link = await world.captureLink();
  await page.goto(link);
  await expect(page.getByRole("button", { name: "端末のカメラで撮る" })).toBeVisible();
  await expect(page.getByRole("link", { name: "スワイプ" })).toBeHidden();

  await page.locator("input[type=file]").setInputFiles(clip);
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
    .setInputFiles({ ...clip, buffer: Buffer.from("not a video") });
  await page.getByRole("button", { name: "送る" }).click();
  await expect(page.getByRole("status")).toContainText("映像トラックを確認できませんでした");

  await page.getByRole("button", { name: "撮り直す" }).click();
  await expect(page.getByRole("button", { name: "端末のカメラで撮る" })).toBeVisible();
  await page.locator("input[type=file]").setInputFiles(clip);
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
  await page.locator("input[type=file]").setInputFiles(playable);
  await page.getByRole("button", { name: "送る" }).hover();

  await page.mouse.down();
  await expect(page.locator("video")).toHaveJSProperty("videoWidth", 320);
  await page.mouse.up();

  await expect(page.getByRole("heading", { name: "撮影できました" })).toBeVisible();
  expect(await world.uploadedVideos()).toBe(1);
});
