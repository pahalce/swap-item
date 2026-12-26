import { videoBytes } from "../tests/video-bytes.ts";
import { expect, test } from "./world.ts";

const clip = { name: "clip.mp4", mimeType: "video/mp4", buffer: Buffer.from(videoBytes) };

test("AIから届いたリンクで動画を選び、確かめて送り、チャットへ戻るよう案内されること", async ({
  page,
  world,
}) => {
  const link = await world.captureLink();
  await page.goto(link);
  await expect(page.getByRole("button", { name: "端末のカメラで撮る" })).toBeVisible();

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
