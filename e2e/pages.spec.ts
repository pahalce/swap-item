import { expect, test } from "./world.ts";

test("自分の品を開いたままの時、件数が変わった時だけ読み上げること", async ({ page, world }) => {
  await page.clock.install();
  await world.login();
  await world.item({ title: "本" });
  await page.goto(world.origin + "/items/mine");
  const announced = page.locator("[aria-live]");
  const time = page.locator(".report-head small");
  const nextMinute = async () => {
    await time.evaluate((shown) => shown.replaceChildren("更新前"));
    await page.clock.runFor(60_000);
    await expect(time).toContainText("時点");
  };
  await announced.evaluate((region) => {
    new MutationObserver(() => region.setAttribute("data-announced", "")).observe(region, {
      childList: true,
      subtree: true,
    });
  });

  await test.step("件数が同じなら、時刻だけが新しくなる", async () => {
    await nextMinute();

    await expect(announced).not.toHaveAttribute("data-announced");
  });

  await test.step("品が増えると、件数が読み上げられる", async () => {
    await world.item({ title: "時計" });
    await nextMinute();

    await expect(announced).toHaveAttribute("data-announced");
    await expect(announced).toContainText(/相手を探している品\s*2 件/);
  });
});

test("自分の品を開いている間にログインの期限が切れた時、そのことが読み上げられること", async ({
  page,
  world,
}) => {
  await page.clock.install();
  await world.login();
  await world.item({ title: "本" });
  await page.goto(world.origin + "/items/mine");
  await world.endSessions();

  await page.clock.runFor(60_000);

  await expect(page.locator("[aria-live]")).toContainText("ログインの有効期限が切れました");
});

for (const { condition, copies, message } of [
  { condition: "できた", copies: true, message: "コピーしました。" },
  { condition: "できなかった", copies: false, message: "コピーできませんでした。" },
]) {
  test(`接続先のURLをコピー${condition}時、結果が読み上げでも分かること`, async ({
    page,
    world,
  }) => {
    await page.addInitScript((allowed) => {
      navigator.clipboard.writeText = () =>
        allowed ? Promise.resolve() : Promise.reject(new Error("denied"));
    }, copies);
    await page.goto(world.origin + "/guide");

    await page.getByRole("button", { name: "MCPサーバーのURLをコピー" }).click();

    await expect(page.getByRole("status").filter({ hasText: message })).toBeVisible();
  });
}

test("ChatGPTをつないだ直後に送る言葉が分かり、Museには同じ頼みがつなぐ文面だけで伝わること", async ({
  page,
  world,
}) => {
  await page.goto(world.origin + "/guide");

  const steps = page.locator("details").filter({ hasText: "ChatGPTの手順" }).locator("li");
  const lastStep = (await steps.last().textContent()) ?? "";
  const museRequest = await page.locator("textarea").inputValue();

  const quoted = Array.from(lastStep.matchAll(/「(.+?)」/gu), ([, words = ""]) => words);
  expect(quoted.filter((words) => museRequest.includes(words))).toHaveLength(1);
});

test("画面を開き直す時、見た目の指定をサーバーに問い合わせずに使えること", async ({
  page,
  world,
}) => {
  await page.goto(world.origin + "/guide");
  const links = await page
    .locator("link[rel=stylesheet]")
    .evaluateAll((found) => found.map((link) => link.getAttribute("href") ?? ""));

  const served = await Promise.all(
    links.map(async (link) => {
      const response = await page.request.get(world.origin + link);
      return [response.status(), response.headers()["cache-control"]];
    }),
  );

  const keptForGood = [200, "public, max-age=31536000, immutable"];
  expect(links).toEqual([
    expect.stringMatching(/^\/app\/hashed\/pages-/),
    expect.stringMatching(/^\/app\/hashed\/fonts-/),
  ]);
  expect(served).toEqual([keptForGood, keptForGood]);
});
