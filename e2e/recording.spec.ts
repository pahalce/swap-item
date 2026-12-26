import { expect, test } from "./world.ts";

test.use({
  permissions: ["camera", "microphone"],
  launchOptions: {
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
  },
});

test("カメラを許可した時、その場で録画して送れること", async ({ page, world }) => {
  await page.goto(await world.captureLink());

  await page.getByRole("button", { name: "撮影を開始" }).click();
  await expect(page.getByRole("status")).toContainText("1 / 30 秒");
  await page.getByRole("button", { name: "停止" }).click();
  await page.getByRole("button", { name: "送る" }).click();

  await expect(page.getByRole("heading", { name: "撮影できました" })).toBeVisible();
  expect(await world.uploadedVideos()).toBe(1);
});
