import type { Page } from "@playwright/test";
import { setTimeout } from "node:timers/promises";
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

const untilStillIsGivenUpMs = 3000;

const pauseClock = async (page: Page) => {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(60_000);
};

const filmAndSend = async (page: Page) => {
  await expect(page.getByRole("button", { name: "端末のカメラで撮る" })).toBeVisible();
  await page.locator("input[type=file]").setInputFiles(headerOnlyVideo);
  await expect(page.getByRole("button", { name: "送る" })).toBeVisible();
  await page.clock.runFor(untilStillIsGivenUpMs);
  await page.getByRole("button", { name: "送る" }).click();
  await expect(page.getByRole("heading", { name: "撮影できました" })).toBeVisible();
};

const chat = "https://chat.example/";
const openChat = async (page: Page, link: string) => {
  await page.route(chat, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<meta charset="utf-8"><a href="${link}">撮影する</a><a href="${link}" target="_blank">新しいタブで撮影する</a>`,
    }),
  );
  await page.goto(chat);
};

const filmFromChatOpenedAfterAnotherPage = async (page: Page, origin: string, link: string) => {
  await page.goto(origin + "/guide");
  await openChat(page, link);
  await page.getByRole("link", { name: "撮影する", exact: true }).click();
  await filmAndSend(page);
};

const holdFonts = async (page: Page) => {
  const { promise: released, resolve: release } = Promise.withResolvers<void>();
  await page.route(/\/fonts-[^/]+\.css$/, async (route) => {
    await released;
    await route.continue();
  });
  return release;
};

const loadChatSlowly = (page: Page) =>
  page.route(chat, async (route) => {
    await setTimeout(2500);
    await route.fallback();
  });

const keepPageOnGoingBack = async (page: Page) => {
  const attempts = await page.evaluateHandle(() => {
    const count = { value: 0 };
    history.back = () => {
      count.value += 1;
    };
    return count;
  });
  return () => attempts.evaluate((count) => count.value);
};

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

test("端末のカメラで撮る時、公開範囲、映さないもの、長さの目安が、動画を選ぶ前だけに出ること", async ({
  page,
  world,
}) => {
  const privacy = page.getByText("音声");
  const length = page.getByText("10〜20秒");
  await page.goto(await world.captureLink());
  await expect(page.getByRole("button", { name: "端末のカメラで撮る" })).toBeInViewport({
    ratio: 1,
  });
  await expect(privacy).toBeInViewport({ ratio: 1 });
  await expect(privacy).toContainText("ログイン");
  await expect(privacy).toContainText("製造番号");
  await expect(length).toBeInViewport({ ratio: 1 });

  await page.locator("input[type=file]").setInputFiles(headerOnlyVideo);

  await expect(page.getByRole("heading", { name: "この動画で送りますか？" })).toBeVisible();
  await expect(privacy).toBeHidden();
  await expect(length).toBeHidden();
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

test("空の動画を選んだ時、記録できなかったことが読み上げでも分かり、送れないこと", async ({
  page,
  world,
}) => {
  await page.goto(await world.captureLink());
  await expect(page.getByRole("button", { name: "端末のカメラで撮る" })).toBeVisible();

  await page
    .locator("input[type=file]")
    .setInputFiles({ ...headerOnlyVideo, buffer: Buffer.alloc(0) });

  await expect(page.getByRole("status")).toContainText("動画を記録できませんでした");
  await expect(page.locator(":focus")).toHaveAccessibleDescription(/動画を記録できませんでした/);
  await expect(page.getByRole("button", { name: "撮り直す" })).toBeVisible();
  await expect(page.getByRole("button", { name: "送る" })).toBeHidden();
});

test("80 MBを超える動画を選んだ時、長すぎることが読み上げでも分かり、送れないこと", async ({
  page,
  world,
}) => {
  await page.goto(await world.captureLink());
  await expect(page.getByRole("button", { name: "端末のカメラで撮る" })).toBeVisible();

  await chooseVideoOfSize(page, 80_000_001);

  await expect(page.getByRole("status")).toContainText("動画が長すぎます");
  await expect(page.locator(":focus")).toHaveAccessibleDescription(/動画が長すぎます/);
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

test("チャットと同じタブで撮影を終えた時、「チャットに戻る」でチャットに戻ること", async ({
  page,
  world,
}) => {
  await pauseClock(page);
  await openChat(page, await world.captureLink());
  await page.getByRole("link", { name: "撮影する", exact: true }).click();
  await filmAndSend(page);

  await page.getByRole("button", { name: "チャットに戻る" }).click();

  await expect(page).toHaveURL(chat);
});

test("チャットから開いた新しいタブで撮影を終えた時、「チャットに戻る」でタブが閉じること", async ({
  page,
  world,
}) => {
  await pauseClock(page);
  await openChat(page, await world.captureLink());
  const opened = page.waitForEvent("popup");
  await page.getByRole("link", { name: "新しいタブで撮影する" }).click();
  const camera = await opened;
  await filmAndSend(camera);

  const closed = camera.waitForEvent("close");
  await camera.getByRole("button", { name: "チャットに戻る" }).click();

  await closed;
});

test("チャットと同じタブで撮影を終えて何も押さない時、自動でチャットに戻ること", async ({
  page,
  world,
}) => {
  await pauseClock(page);
  await openChat(page, await world.captureLink());
  await page.getByRole("link", { name: "撮影する", exact: true }).click();
  await filmAndSend(page);

  await page.clock.runFor(1800);

  await expect(page).toHaveURL(chat);
});

test("撮影ページの読み込みが終わる前に撮影を終えて何も押さない時も、自動でチャットに戻ること", async ({
  page,
  world,
}) => {
  await pauseClock(page);
  await openChat(page, await world.captureLink());
  const loadFonts = await holdFonts(page);
  await page.getByRole("link", { name: "撮影する", exact: true }).click({ noWaitAfter: true });
  await filmAndSend(page);
  expect(await page.evaluate(() => document.readyState)).not.toBe("complete");

  loadFonts();
  await page.waitForLoadState();
  await page.clock.runFor(1800);

  await expect(page).toHaveURL(chat);
});

test("チャットの読み込みが遅い時、「チャットに戻る」を1回押すと、その前のページへ行き過ぎずチャットに戻ること", async ({
  page,
  world,
}) => {
  await page.clock.install();
  await filmFromChatOpenedAfterAnotherPage(page, world.origin, await world.captureLink());
  await loadChatSlowly(page);

  await page.getByRole("button", { name: "チャットに戻る" }).click({ noWaitAfter: true });

  await expect(page).not.toHaveURL(/capture/);
  await expect(page).toHaveURL(chat);
});

test("チャットの読み込みが遅い時、「チャットに戻る」を何度押しても、その前のページへ行き過ぎずチャットに戻ること", async ({
  page,
  world,
}) => {
  await page.clock.install();
  await filmFromChatOpenedAfterAnotherPage(page, world.origin, await world.captureLink());
  await loadChatSlowly(page);

  await page.getByRole("button", { name: "チャットに戻る" }).evaluate((button: HTMLElement) => {
    setInterval(() => button.click(), 300);
  });

  await expect(page).not.toHaveURL(/capture/);
  await expect(page).toHaveURL(chat);
});

test("チャットに戻れず撮影ページに残った時、「チャットに戻る」をもう一度押せること", async ({
  page,
  world,
}) => {
  await pauseClock(page);
  await openChat(page, await world.captureLink());
  await page.getByRole("link", { name: "撮影する", exact: true }).click();
  await filmAndSend(page);
  const attempts = await keepPageOnGoingBack(page);
  const back = page.getByRole("button", { name: "チャットに戻る" });
  await back.click();
  await expect.poll(attempts).toBe(1);

  await page.clock.runFor(30_000);
  await back.click();

  await expect.poll(attempts).toBe(2);
});

test("チャットに戻った後、ブラウザの「進む」で撮影ページがそのまま復帰した時、自動では戻らず、「チャットに戻る」をすぐ押せること", async ({
  page,
  world,
}) => {
  await pauseClock(page);
  await openChat(page, await world.captureLink());
  await page.getByRole("link", { name: "撮影する", exact: true }).click();
  await filmAndSend(page);
  const attempts = await keepPageOnGoingBack(page);
  const back = page.getByRole("button", { name: "チャットに戻る" });
  await back.click();
  await expect.poll(attempts).toBe(1);

  await page.evaluate(() =>
    dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })),
  );
  await page.clock.runFor(1800);
  await back.click();

  await expect.poll(attempts).toBe(2);
});

test("ほかのページを開いていたタブにリンクを貼り付けて撮影を終えた時、「チャットに戻る」は出ず、案内が残ること", async ({
  page,
  world,
}) => {
  await pauseClock(page);
  await page.goto(world.origin + "/guide");
  await page.goto(await world.captureLink());

  await filmAndSend(page);
  await page.clock.runFor(1800);

  await expect(page.getByText("チャットに戻って「撮影したよ」と送ってください。")).toBeVisible();
  await expect(page.getByRole("button", { name: "チャットに戻る" })).toBeHidden();
});

test("動画を選んで送った時、画面が変わるたびに、その見出しから続けられること", async ({
  page,
  world,
}) => {
  await page.goto(await world.captureLink());
  await expect(page.getByRole("button", { name: "端末のカメラで撮る" })).toBeVisible();

  await page.locator("input[type=file]").setInputFiles(headerOnlyVideo);
  await expect(page.getByRole("heading", { name: "この動画で送りますか？" })).toBeFocused();
  await page.getByRole("button", { name: "送る" }).press("Enter");

  await expect(page.getByRole("heading", { name: "撮影できました" })).toBeFocused();
});

test("送れなかった時、「送る」から続けて送り直せること", async ({ page, world }) => {
  const link = await world.captureLink();
  await page.goto(link);
  await expect(page.getByRole("button", { name: "端末のカメラで撮る" })).toBeVisible();
  await page.locator("input[type=file]").setInputFiles(headerOnlyVideo);
  await page.route(link, (route) => route.abort(), { times: 1 });
  const send = page.getByRole("button", { name: "送る" });

  await send.press("Enter");
  await expect(page.getByRole("status")).toContainText("送れませんでした");
  await expect(send).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(page.getByRole("heading", { name: "撮影できました" })).toBeVisible();
  expect(await world.uploadedVideos()).toBe(1);
});

test("送信中に「送る」をもう一度押した時、二重に送らないこと", async ({ page, world }) => {
  const link = await world.captureLink();
  await page.goto(link);
  await expect(page.getByRole("button", { name: "端末のカメラで撮る" })).toBeVisible();
  await page.locator("input[type=file]").setInputFiles(headerOnlyVideo);
  let sent = 0;
  await page.route(link, (route) => {
    sent += 1;
    return route.continue();
  });

  await page.getByRole("button", { name: "送る" }).evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
  await expect(page.getByRole("heading", { name: "撮影できました" })).toBeVisible();

  expect(sent).toBe(1);
});
