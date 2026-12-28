import { expect, test } from "./world.ts";

const longerThanDoubleTapMs = 600;
const longerThanOneCountMs = 1500;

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
  await page.waitForTimeout(longerThanDoubleTapMs);
  await page.getByRole("button", { name: "送る" }).click();

  await expect(page.getByRole("heading", { name: "撮影できました" })).toBeVisible();
  expect(await world.uploadedVideos()).toBe(1);
});

test.describe("小さいスマホの時", () => {
  test.use({ viewport: { width: 320, height: 568 } });

  test("公開範囲、映さないもの、長さの目安が撮影を始める前だけに出て、開始も停止もスクロールせずに押せること", async ({
    page,
    world,
  }) => {
    const privacy = page.getByText("音声");
    const length = page.getByText("10〜20秒");
    await page.goto(await world.captureLink());

    await test.step("撮影を始める前", async () => {
      await expect(page.getByRole("button", { name: "撮影を開始" })).toBeInViewport({ ratio: 1 });
      await expect(privacy).toBeInViewport({ ratio: 1 });
      await expect(privacy).toContainText("ログイン");
      await expect(privacy).toContainText("製造番号");
      await expect(length).toBeInViewport({ ratio: 1 });
    });

    await test.step("撮影中", async () => {
      await page.getByRole("button", { name: "撮影を開始" }).click();
      await expect(page.getByRole("status")).toContainText("1 / 30 秒");
      await expect(page.getByRole("button", { name: "停止" })).toBeInViewport({ ratio: 1 });
      await expect(privacy).toBeHidden();
      await expect(length).toBeHidden();
    });

    await test.step("確認", async () => {
      await page.getByRole("button", { name: "停止" }).click();
      await expect(page.getByRole("button", { name: "送る" })).toBeInViewport({ ratio: 1 });
      await expect(privacy).toBeHidden();
      await expect(length).toBeHidden();
    });
  });
});

test("「停止」を二度押しした時、撮り直しにならず、撮った動画を送れること", async ({
  page,
  world,
  hasTouch,
}) => {
  await page.goto(await world.captureLink());
  await page.getByRole("button", { name: "撮影を開始" }).click();
  await expect(page.getByRole("status")).toContainText("1 / 30 秒");
  const stop = page.getByRole("button", { name: "停止" });
  await stop.scrollIntoViewIfNeeded();
  const box = await stop.boundingBox();
  const [x, y] = [box!.x + box!.width / 2, box!.y + box!.height / 2];
  const press = () => (hasTouch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));

  await press();
  await expect(page.getByRole("heading", { name: "この動画で送りますか？" })).toBeVisible();
  await press();
  await page.waitForTimeout(longerThanDoubleTapMs);
  await page.getByRole("button", { name: "送る" }).click({ timeout: 5000 });

  await expect(page.getByRole("heading", { name: "撮影できました" })).toBeVisible();
  expect(await world.uploadedVideos()).toBe(1);
});

test("録画が止まりきる前に「停止」をもう一度押した時、確認の画面で秒数が進まないこと", async ({
  page,
  world,
}) => {
  await page.goto(await world.captureLink());
  await page.getByRole("button", { name: "撮影を開始" }).click();
  await expect(page.getByRole("status")).toContainText("1 / 30 秒");

  await page.getByRole("button", { name: "停止" }).evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
  await expect(page.getByRole("heading", { name: "この動画で送りますか？" })).toBeVisible();
  await page.waitForTimeout(longerThanOneCountMs);

  await expect(page.getByText("/ 30 秒")).toBeHidden();
});

test("30秒撮り続けた時、自動で止まり、確認の画面の見出しから続けられること", async ({
  page,
  world,
}) => {
  await page.clock.install({ time: 0 });
  await page.goto(await world.captureLink());
  await expect(page.getByRole("button", { name: "撮影を開始" })).toBeVisible();
  await page.clock.pauseAt(60_000);
  await page.getByRole("button", { name: "撮影を開始" }).click();

  await page.clock.runFor(29_000);
  await expect(page.getByRole("status")).toContainText("29 / 30 秒");
  await expect(page.getByRole("button", { name: "停止" })).toBeEnabled();
  await page.clock.runFor(1000);

  await expect(page.getByRole("heading", { name: "この動画で送りますか？" })).toBeFocused();
  await expect(page.getByRole("button", { name: "停止" })).toBeHidden();
});

test("キーボードで録画を止めた時、確認の画面の見出しから続けられること", async ({
  page,
  world,
}) => {
  await page.goto(await world.captureLink());
  await page.getByRole("button", { name: "撮影を開始" }).press("Enter");
  await expect(page.getByRole("status")).toContainText("1 / 30 秒");

  await page.getByRole("button", { name: "停止" }).press("Enter");

  await expect(page.getByRole("heading", { name: "この動画で送りますか？" })).toBeFocused();
});

test("録画を始められなかった時、端末のカメラのボタンから続けられること", async ({
  page,
  world,
}) => {
  await page.addInitScript(() => {
    MediaRecorder.prototype.start = () => {
      throw new DOMException("denied", "NotSupportedError");
    };
  });
  await page.goto(await world.captureLink());

  await page.getByRole("button", { name: "撮影を開始" }).press("Enter");

  await expect(page.getByRole("button", { name: "端末のカメラで撮る" })).toBeFocused();
});
