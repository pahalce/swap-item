import { expect, test } from "./world.ts";

const candidates = (count: number) => ({ name: `ほしい ${count}件` });

test("品を次々に投げて相手とつながり、思い直した品は戻せること", async ({ page, world, swipe }) => {
  await world.login();
  await world.item({ title: "文庫本", tags: ["本"], wants: "カメラ" });
  await world.item({ title: "ギター", owner: "a", photo: "/seed/guitar.jpg", wants: "絵" });
  await world.item({ title: "ケトル", owner: "b", photo: "/seed/kettle.jpg", wants: "絵" });
  await world.item({ title: "カメラ", owner: "c", photo: "/seed/camera.jpg", wants: "本" });

  await test.step("自分の品を希望している人の品が最初に出る", async () => {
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

test("マッチした時、そのまま交換するか決めに行けること", async ({ page, world, swipe }) => {
  await world.login();
  await world.item({ title: "文庫本", tags: ["本"], wants: "絵" });
  await world.item({ title: "カメラ", owner: "c", photo: "/seed/camera.jpg", wants: "本" });
  await swipe.open();

  await swipe.throwCard(170);
  await page.getByRole("link", { name: "交換するか決める" }).click();

  await expect(page.getByRole("heading", { name: "この交換でどうですか？" })).toBeVisible();
  await expect(page.getByRole("button", { name: /交換する/u })).toBeVisible();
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
    await page.getByRole("button", { name: "ケトルを「ほしい」から外す" }).click();
    await expect.poll(world.likes).toEqual([]);
  });
});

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

  const held = await swipe.hold(0, { y: 160 });
  const scrolled = await page.evaluate(() => [scrollX, scrollY]);
  await held.rest();
  await held.up();

  expect(scrolled).toEqual([0, 0]);
  const { width, content } = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth,
  }));
  expect(content).toBe(width);
  await expect(swipe.title()).toHaveText("ケトル");
});
