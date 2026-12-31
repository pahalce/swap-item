import type { Page } from "@playwright/test";
import { expect, test } from "./world.ts";

const candidates = (count: number) => ({ name: `ほしい ${count}件` });

test("品を次々に投げて相手とつながり、思い直した品は戻せること", async ({ page, world, swipe }) => {
  await world.login();
  const book = await world.item({ title: "文庫本" });
  await world.item({ title: "ギター", owner: "a", photo: "/seed/guitar.jpg" });
  await world.item({ title: "ケトル", owner: "b", photo: "/seed/kettle.jpg" });
  await world.like(
    await world.item({ title: "カメラ", owner: "c", photo: "/seed/camera.jpg" }),
    book,
  );

  await test.step("自分の品をほしい人の品が最初に出る", async () => {
    await swipe.open();
    await expect(swipe.title()).toHaveText("カメラ");
  });

  await test.step("少し動かして離すと、何も決まらず元の位置へ戻る", async () => {
    const before = await swipe.top.boundingBox();
    const held = await swipe.hold(50);
    await held.rest();
    await held.up();
    await expect
      .poll(async () => Math.abs(((await swipe.top.boundingBox())?.x ?? 0) - (before?.x ?? 0)))
      .toBeLessThan(1);
    await expect(swipe.title()).toHaveText("カメラ");
  });

  await test.step("右へ投げると「ほしい」に入り、マッチしたと分かる", async () => {
    await swipe.throwCard(170);
    const match = page.getByRole("dialog", { name: "マッチしました" });
    await expect(match).toBeVisible();
    await page.waitForTimeout(600);
    await match.getByRole("button", { name: "あとで決める" }).click();
    await expect(match).toBeHidden();
    expect(await world.likes()).toEqual(["カメラ"]);
  });

  await test.step("左へ投げると見送り、戻すと同じカードが帰ってくる", async () => {
    await expect(swipe.title()).toHaveText("ケトル");
    await swipe.throwCard(-170);
    await expect(swipe.title()).toHaveText("ギター");
    await expect.poll(world.passes).toEqual(["ケトル"]);

    await page.getByRole("button", { name: "戻す" }).click();
    await expect(swipe.title()).toHaveText("ケトル");
    await expect.poll(world.passes).toEqual([]);
  });

  await test.step("開き直しても、「ほしい」と残りのカードが続きから出る", async () => {
    await swipe.open();
    await expect(page.getByRole("button", candidates(1))).toBeVisible();
    await expect(swipe.title()).toHaveText("ケトル");
  });
});

test("詳細を読んでから決め、「ほしい」から外せること", async ({ page, world, swipe }) => {
  await world.login();
  await world.item({ title: "文庫本" });
  await world.item({ title: "ケトル", owner: "b", photo: "/seed/kettle.jpg" });
  await swipe.open();

  await test.step("カードを押すと詳細が開き、閉じるとカードに戻る", async () => {
    await swipe.top.click({ position: { x: 90, y: 90 } });
    const detail = page.getByRole("dialog", { name: "ケトル" });
    await expect(detail).toContainText("ケトルの説明");
    await page.waitForTimeout(600);
    await detail.getByRole("button", { name: "閉じる" }).click();
    await expect(detail).toBeHidden();
  });

  await test.step("ボタンでも「ほしい」に入れられる", async () => {
    await page.getByRole("button", { name: "ほしい", exact: true }).click();
    await expect(page.getByRole("heading", { name: "全部見ました" })).toBeVisible();
    await expect.poll(world.likes).toEqual(["ケトル"]);
  });

  await test.step("「ほしい」の一覧から外す", async () => {
    await page.getByRole("button", candidates(1)).click();
    await page.waitForTimeout(600);
    await page.getByRole("button", { name: "ケトルを「ほしい」から外す" }).click();
    await expect.poll(world.likes).toEqual([]);
  });
});

test("「詳細」を二度押しした時、2回目で「ほしい」が決まらず、詳細が開いたままになること", async ({
  page,
  world,
  swipe,
}) => {
  await world.login();
  await world.item({ title: "文庫本" });
  await world.item({ title: "ケトル", owner: "b" });
  await swipe.open();
  const details = await page.getByRole("button", { name: "詳細" }).boundingBox();
  const at = [(details?.x ?? 0) + 20, (details?.y ?? 0) + 20] as const;

  await page.mouse.click(...at);
  await page.waitForTimeout(300);
  await page.mouse.click(...at);

  await page.waitForTimeout(600);
  await expect(page.getByRole("dialog", { name: "ケトル" })).toBeVisible();
  expect(await world.likes()).toEqual([]);
});

test("「ほしい」の件数を二度押しした時、一覧が開いたままになり、その後は外側を押して閉じられること", async ({
  page,
  world,
  swipe,
}) => {
  await world.login();
  await world.item({ title: "文庫本" });
  await world.item({ title: "ケトル", owner: "b" });
  await swipe.open();
  const count = await page.getByRole("button", candidates(0)).boundingBox();
  const at = [(count?.x ?? 0) + 20, (count?.y ?? 0) + 20] as const;
  const list = page.getByRole("dialog", { name: "ほしい品" });

  await page.mouse.click(...at);
  await page.waitForTimeout(300);
  await page.mouse.click(...at);

  await page.waitForTimeout(600);
  await expect(list).toBeVisible();
  await page.mouse.click(8, 8);
  await expect(list).toBeHidden();
});

test("「ほしい」の件数を二度押しし、2回目の処理が遅れた時も、一覧が開いたままになること", async ({
  page,
  world,
  swipe,
}) => {
  await world.login();
  await world.item({ title: "文庫本" });
  await world.item({ title: "ケトル", owner: "b" });
  await swipe.open();
  const count = await page.getByRole("button", candidates(0)).boundingBox();
  const at = [(count?.x ?? 0) + 20, (count?.y ?? 0) + 20] as const;

  await page.mouse.click(...at);
  await page.waitForTimeout(150);
  await page.evaluate(() => {
    setTimeout(() => {
      const start = performance.now();
      let now = start;
      while (now - start < 700) {
        now = performance.now();
      }
    });
  });
  await page.mouse.click(...at);

  await page.waitForTimeout(600);
  await expect(page.getByRole("dialog", { name: "ほしい品" })).toBeVisible();
});

test("「ほしい」の一覧で「外す」を二度押しした時、押した1件だけが外れ、間を置けば同じ位置で続けて外せること", async ({
  page,
  world,
  swipe,
}) => {
  await world.login();
  const book = await world.item({ title: "文庫本" });
  for (const title of ["ケトル", "ギター", "カメラ"]) {
    await world.like(book, await world.item({ title, owner: "b" }));
  }
  await world.item({ title: "双眼鏡", owner: "b" });
  await swipe.open();
  await page.getByRole("button", candidates(3)).click();
  await page.waitForTimeout(600);
  const remove = await page
    .getByRole("button", { name: "ギターを「ほしい」から外す" })
    .boundingBox();
  const at = [(remove?.x ?? 0) + 20, (remove?.y ?? 0) + 20] as const;

  await page.mouse.click(...at);
  await page.waitForTimeout(200);
  await page.mouse.click(...at);

  await page.waitForTimeout(600);
  await expect.poll(world.likes).toEqual(["カメラ", "ケトル"]);
  await page.mouse.click(...at);
  await expect.poll(world.likes).toHaveLength(1);
});

test("文字を大きくしたスマホで先頭の「外す」を二度押しした時、下りてきた「マッチ」のリンクで画面が移らないこと", async ({
  page,
  world,
  swipe,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await world.login();
  const book = await world.item({ title: "文庫本" });
  for (const title of ["ケトル", "ギター"]) {
    await world.like(book, await world.item({ title, owner: "b" }));
  }
  await world.item({ title: "双眼鏡", owner: "b" });
  await swipe.open();
  await page.addStyleTag({ content: "html { font-size: 24px }" });
  await page.getByRole("button", candidates(2)).click();
  await page.waitForTimeout(600);
  const remove = await page
    .getByRole("button", { name: "ギターを「ほしい」から外す" })
    .boundingBox();
  const at = [
    (remove?.x ?? 0) + (remove?.width ?? 0) / 2,
    (remove?.y ?? 0) + (remove?.height ?? 0) / 2,
  ] as const;

  await page.mouse.click(...at);
  await page.waitForTimeout(200);
  await page.mouse.click(...at);

  await page.waitForTimeout(600);
  await expect(page.getByRole("dialog", { name: "ほしい品" })).toBeVisible();
  await expect.poll(world.likes).toEqual(["ケトル"]);
});

for (const { how, close } of [
  {
    how: "閉じるボタンで",
    close: (page: Page) => page.getByRole("button", { name: "閉じる" }).click(),
  },
  { how: "外側を押して", close: (page: Page) => page.mouse.click(8, 8) },
]) {
  test(`詳細を${how}閉じた直後にカードの操作を押した時、押したとおりに決まること`, async ({
    page,
    world,
    swipe,
  }) => {
    await world.login();
    await world.item({ title: "文庫本" });
    await world.item({ title: "ケトル", owner: "b" });
    await swipe.open();
    const pass = await page.getByRole("button", { name: "見送る", exact: true }).boundingBox();
    await page.getByRole("button", { name: "詳細" }).click();
    await expect(page.getByRole("dialog", { name: "ケトル" })).toBeVisible();
    await page.waitForTimeout(600);

    await close(page);
    await page.waitForTimeout(60);
    await page.mouse.click((pass?.x ?? 0) + 20, (pass?.y ?? 0) + 20);

    await expect.poll(world.passes).toEqual(["ケトル"]);
  });
}

test("見送った品だけが残った時、もう一度見られること", async ({ page, world, swipe }) => {
  await world.login();
  await world.item({ title: "文庫本" });
  await world.item({ title: "ケトル", owner: "b" });
  await swipe.open();
  await swipe.throwCard(-170);

  await page.getByRole("button", { name: "見送った品をもう一度見る" }).click();

  await expect(swipe.title()).toHaveText("ケトル");
  expect(await world.passes()).toEqual([]);
});

test("途中でログインが切れた時、選択を失わずログインし直せること", async ({
  page,
  world,
  swipe,
}) => {
  await world.login();
  await world.skipGoogleScreen();
  await world.item({ title: "文庫本" });
  await world.item({ title: "ケトル", owner: "b" });
  await swipe.open();
  await expect(swipe.title()).toHaveText("ケトル");
  await world.endSessions();

  await swipe.throwCard(170);
  await page.getByRole("button", { name: "ログイン" }).click();
  await page.getByRole("link", { name: "Googleでログイン" }).click();

  await expect(swipe.title()).toHaveText("ケトル");
});

test("カードを上下に動かしても、ページが動いたり更新されたりしないこと", async ({
  page,
  world,
  swipe,
}) => {
  await world.login();
  await world.item({ title: "文庫本" });
  await world.item({ title: "ケトル", owner: "b" });
  await swipe.open();
  await expect(swipe.title()).toHaveText("ケトル");
  const before = await swipe.top.boundingBox();

  const held = await swipe.hold(0, { y: 160 });
  const during = await swipe.top.boundingBox();
  await held.rest();
  await held.up();

  expect((during?.y ?? 0) - (before?.y ?? 0)).toBeCloseTo(160);
  const { width, content } = await page.evaluate(() => ({
    width: document.body.getBoundingClientRect().width,
    content: document.documentElement.scrollWidth,
  }));
  expect(content).toBe(width);
  await expect(swipe.title()).toHaveText("ケトル");
});

test.describe("横向きのスマホのように高さが低い時", () => {
  test.skip(
    ({ browserName }) => browserName !== "chromium",
    "指の操作をブラウザに送れるのはChromiumだけ",
  );
  test.use({ viewport: { width: 740, height: 300 }, isMobile: true, hasTouch: true });

  test("カードの上から縦にスクロールして操作を出し、横へ投げて決められること", async ({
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

    await swipe.throwCard(170);
    await expect.poll(world.likes).toEqual(["ケトル"]);
  });

  test("カードの上で2本の指を広げた時、画面が拡大されること", async ({ page, world, swipe }) => {
    await world.login();
    await world.item({ title: "文庫本" });
    await world.item({ title: "ケトル", owner: "b" });
    await swipe.open();

    await swipe.spreadFingersOnCard();

    await expect.poll(() => page.evaluate(() => visualViewport?.scale)).toBeGreaterThan(1);
  });

  test("画面がスクロールしない高さでは、縦寄りの斜めに投げても決められること", async ({
    page,
    world,
    swipe,
  }) => {
    await page.setViewportSize({ width: 740, height: 400 });
    await world.login();
    await world.item({ title: "文庫本" });
    await world.item({ title: "ケトル", owner: "b" });
    await swipe.open();

    const held = await swipe.hold(170, { y: 190 });
    await held.up();

    await expect.poll(world.likes).toEqual(["ケトル"]);
  });
});

test("画面を開いたまま相手がマッチを断った時、渡す品を変えると、決めるマッチの件数から外れること", async ({
  page,
  world,
  swipe,
}) => {
  await world.login();
  const book = await world.item({ title: "文庫本" });
  await world.item({ title: "ボードゲーム" });
  await world.like(await world.item({ title: "カメラ", owner: "c" }), book);
  const count = page.getByRole("link", { name: /マッチ.*あなたが決めるマッチ/u });
  const changeOffer = async (name: string) => {
    await page.getByRole("combobox", { name: /^渡す品/u }).click();
    await page.waitForTimeout(600);
    await page.getByRole("option", { name }).click();
    await expect(page.getByRole("combobox", { name: `渡す品 ${name}` })).toBeVisible();
    await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
  };

  await test.step("マッチを後で決めることにすると、件数に入る", async () => {
    await page.goto(`${world.origin}/items/swipe?item=${book}`);
    await expect(swipe.title()).toHaveText("カメラ");
    await swipe.throwCard(170);
    const match = page.getByRole("dialog", { name: "マッチしました" });
    await expect(match).toBeVisible();
    await page.waitForTimeout(600);
    await match.getByRole("button", { name: "あとで決める" }).click();
    await expect(count).toHaveAccessibleName(/あなたが決めるマッチ1件/u);
  });

  await test.step("相手が断った後に渡す品を変えて戻すと、件数から外れる", async () => {
    await world.declineAll("c");
    await changeOffer("ボードゲーム");
    await changeOffer("文庫本");
    await expect(count).toBeHidden();
  });
});
