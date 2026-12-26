import type { Locator, Page } from "@playwright/test";
import { expect, me, test } from "./world.ts";
import type { World } from "./world.ts";

const question = (page: Page) => page.getByRole("heading", { name: "この交換でどうですか？" });
const list = (page: Page) => page.getByRole("heading", { name: "マッチ", exact: true });
const nav = (page: Page, name: string) => page.getByRole("banner").getByRole("link", { name });

async function twoItemsMatched(world: World) {
  await world.login();
  const book = await world.item({ title: "文庫本", photo: "/seed/binoculars.jpg" });
  const kettle = await world.item({ title: "ケトル", owner: "b", photo: "/seed/kettle.jpg" });
  await world.item({ title: "ギター", owner: "c", photo: "/seed/guitar.jpg" });
  return world.proposal([
    { owner: me, give: book, receive: kettle },
    { owner: "b", give: kettle, receive: book },
  ]);
}

async function openList(page: Page, world: World) {
  const deckReady = page.waitForResponse("**/items/swipe.json*");
  await page.goto(world.origin + "/items/proposals");
  await deckReady;
  await page.waitForLoadState("networkidle");
}

test("先に読み込んだ画面へ移る時、通信できなくても、すぐに切り替わって使えること", async ({
  page,
  world,
}) => {
  await twoItemsMatched(world);
  await openList(page, world);
  await page.route("**/*.json*", (route) => route.abort());

  await test.step("一覧からマッチを開く", async () => {
    await page.getByRole("link", { name: /ケトル/u }).click();
    await expect(question(page)).toBeVisible();
  });

  await test.step("ブラウザの「戻る」で一覧へ戻る", async () => {
    await page.goBack();
    await expect(list(page)).toBeVisible();
    await expect(page.getByRole("link", { name: /ケトル/u })).toBeVisible();
  });

  await test.step("スワイプへ移る", async () => {
    await nav(page, "スワイプ").click();
    await expect(page.locator("[data-place=top]").getByRole("heading")).toBeVisible();
    await expect(page).toHaveTitle("スワイプで探す | swap-item");
  });
});

test("次の画面の応答が遅い時、押したことが分かり、届いたら表示されること", async ({
  page,
  world,
}) => {
  await twoItemsMatched(world);
  const answered = Promise.withResolvers<undefined>();
  await page.route("**/items/swipe.json*", async (route) => {
    await answered.promise;
    await route.continue();
  });
  await page.goto(world.origin + "/items/proposals");

  await nav(page, "スワイプ").click();
  await expect(page.getByText("読み込んでいます")).toBeVisible();
  await expect(nav(page, "マッチ")).toContainText("1");
  await expect(page).toHaveTitle(/swap-item/u);
  await expect(nav(page, "スワイプ")).toHaveAttribute("aria-current", "page");
  answered.resolve(undefined);

  await expect(page.locator("[data-place=top]").getByRole("heading")).toBeVisible();
});

async function recordMovingItems(page: Page) {
  await page.evaluate(() => {
    const seen = new Set<string>();
    const look = () => {
      for (const { effect } of document.getAnimations()) {
        const pseudo = effect && "pseudoElement" in effect ? String(effect.pseudoElement) : "";
        const role = /^::view-transition-group\((give|receive)-/u.exec(pseudo)?.[1];
        if (role) {
          seen.add(role);
        }
      }
      document.documentElement.dataset.moved = [...seen].toSorted().join(" ");
      requestAnimationFrame(look);
    };
    look();
  });
  return () => page.locator("html").getAttribute("data-moved");
}

test("マッチを開く時も、一覧へ戻る時も、2つの品が動いてつながること", async ({ page, world }) => {
  await twoItemsMatched(world);
  await openList(page, world);

  const opening = await recordMovingItems(page);
  await page.getByRole("link", { name: /ケトル/u }).click();
  await expect(question(page)).toBeVisible();
  await expect.poll(opening).toBe("give receive");
  await page.waitForTimeout(500);

  await page.reload();
  await page.waitForLoadState("networkidle");
  await page.getByRole("main").getByRole("link", { name: "マッチ" }).click();
  await expect(list(page)).toBeVisible();
  await page.waitForTimeout(500);
  await page.goBack();
  await expect(question(page)).toBeVisible();
  await page.waitForTimeout(500);
  const returning = await recordMovingItems(page);
  await page.goForward();
  await expect(list(page)).toBeVisible();
  await expect.poll(returning).toBe("give receive");
});

test("返事をした直後に一覧へ戻る時、返事をする前の状態が一度も出ないこと", async ({
  page,
  world,
}) => {
  await twoItemsMatched(world);
  await openList(page, world);
  await page.getByRole("link", { name: /ケトル/u }).click();
  await expect(question(page)).toBeVisible();
  await page.route("**/items/proposals.json", async (route) => {
    const beforeAnswer = await route.fetch();
    await page.waitForTimeout(1200);
    await route.fulfill({ response: beforeAnswer });
  });
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.getByRole("button", { name: /交換する$/u }).click();
  await page.waitForTimeout(600);

  await page.getByRole("dialog").getByRole("button", { name: "交換する" }).click();
  await expect(page.getByRole("heading", { name: "相手の返事待ちです" })).toBeVisible();
  await page.evaluate(() => {
    new MutationObserver(() => {
      const undecided = [...document.querySelectorAll("h1,h2")].some(({ textContent }) =>
        /あなたが決める|どうですか/u.test(textContent),
      );
      if (undecided) {
        document.documentElement.dataset.wentBack = "";
      }
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  await page.getByRole("main").getByRole("link", { name: "マッチ" }).click();

  await expect(page.getByRole("heading", { name: "相手の返事待ち" })).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.locator("html")).not.toHaveAttribute("data-went-back");
});

const pressDuringTransition = (link: Locator) =>
  expect(() => link.click({ force: true, timeout: 500 })).toPass();

test("画面が切り替わる途中で次々に移動した時、最後に選んだ画面が使える状態で出ること", async ({
  page,
  world,
}) => {
  await twoItemsMatched(world);
  await openList(page, world);

  for (let round = 0; round < 3; round++) {
    await page.getByRole("link", { name: /ケトル/u }).click({ force: true });
    await page.waitForTimeout(40);
    await page.goBack();
    await page.waitForTimeout(40);
    await pressDuringTransition(nav(page, "スワイプ"));
    await page.waitForTimeout(40);
    await pressDuringTransition(nav(page, "マッチ"));
    await page.waitForTimeout(40);
  }

  await expect(list(page)).toBeVisible();
  await page.waitForTimeout(500);
  await page.getByRole("link", { name: /ケトル/u }).click();
  await expect(question(page)).toBeVisible();
  await expect(page.getByRole("button", { name: /交換する$/u })).toBeVisible();
});

test("スワイプでマッチした後、マッチの画面から戻った時、選んだ品が再び出ないこと", async ({
  page,
  world,
  swipe,
}) => {
  await world.login();
  const book = await world.item({ title: "文庫本" });
  await world.item({ title: "ギター", owner: "a" });
  await world.like(await world.item({ title: "ケトル", owner: "b" }), book);
  await swipe.open();
  await swipe.throwCard(170);
  const decide = page.getByRole("link", { name: "交換するか決める" });
  await expect(decide).toBeVisible();
  await page.waitForTimeout(600);
  await decide.click();
  await expect(question(page)).toBeVisible();

  await page.goBack();

  await expect(swipe.title()).toHaveText("ギター");
  await expect(nav(page, "マッチ")).toContainText("1");
});

test("マッチした品を戻した後にマッチの一覧へ移る時、消えたマッチが出ないこと", async ({
  page,
  world,
  swipe,
}) => {
  await world.login();
  const book = await world.item({ title: "文庫本" });
  await world.like(await world.item({ title: "ケトル", owner: "b" }), book);
  await swipe.open();
  await swipe.throwCard(170);
  const match = page.getByRole("dialog", { name: "マッチしました" });
  await expect(match).toBeVisible();
  await page.waitForTimeout(600);
  await match.getByRole("button", { name: "あとで決める" }).click();
  await expect(match).toBeHidden();
  const refreshed = page.waitForResponse("**/items/proposals.json");
  await page.getByRole("button", { name: "戻す" }).click();
  await refreshed;
  await page.route("**/items/proposals.json", (route) => route.abort());

  await nav(page, "マッチ").click();

  await expect(
    page.getByRole("heading", { name: "いま進んでいるマッチはありません" }),
  ).toBeVisible();
});

test("ログインが切れた後に別の画面へ移る時、ログイン画面が出ること", async ({ page, world }) => {
  await twoItemsMatched(world);
  await page.goto(world.origin + "/items/swipe");
  await expect(page.locator("[data-place=top]")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await world.endSessions();
  await page.clock.setFixedTime(Date.now() + 60_000);

  await nav(page, "マッチ").click();

  await expect(page.getByRole("link", { name: "Googleでログイン" })).toBeVisible();
});

test("返事を送っている間に一覧へ戻り、送れなかった時、そのことと開き直す方法が分かること", async ({
  page,
  world,
}) => {
  await twoItemsMatched(world);
  await openList(page, world);
  await page.getByRole("link", { name: /ケトル/u }).click();
  const failed = Promise.withResolvers<undefined>();
  await page.route("**/answer", async (route) => {
    await failed.promise;
    await route.abort();
  });
  await page.getByRole("button", { name: /交換する$/u }).click();
  await page.waitForTimeout(600);
  await page.getByRole("dialog").getByRole("button", { name: "交換する" }).click();
  await page.goBack();
  await expect(list(page)).toBeVisible();

  failed.resolve(undefined);

  await expect(page.getByText("「ケトル」への返事を送れませんでした")).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "開く" })).toBeInViewport({ ratio: 1 });
  await page.getByRole("button", { name: "開く" }).click();
  await expect(question(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "開く" })).toBeHidden();
});

test("一覧を出した後の更新に失敗した時、見えている一覧を消さないこと", async ({ page, world }) => {
  await twoItemsMatched(world);
  await page.goto(world.origin + "/items/swipe");
  await expect(page.locator("[data-place=top]")).toBeVisible();
  await page.waitForLoadState("networkidle");
  const failing = page.waitForRequest("**/items/proposals.json");
  await page.route("**/items/proposals.json", async (route) => {
    await page.waitForTimeout(500);
    await route.abort();
  });
  await nav(page, "マッチ").click();
  await expect(page.getByRole("link", { name: /ケトル/u })).toBeVisible();
  await page.evaluate(() =>
    dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })),
  );
  await failing;

  await page.waitForTimeout(900);

  await expect(page.getByRole("link", { name: /ケトル/u })).toBeVisible();
});

test("画面を移った時、題が画面ごとに変わり、読み上げが新しい見出しから始まること", async ({
  page,
  world,
}) => {
  await twoItemsMatched(world);
  await openList(page, world);

  await page.getByRole("link", { name: /ケトル/u }).focus();
  await page.keyboard.press("Enter");
  await expect(question(page)).toBeFocused();
  await expect(page).toHaveTitle("ケトルとのマッチ | swap-item");

  await page.goBack();
  await expect(list(page)).toBeFocused();
  await expect(page).toHaveTitle("マッチ | swap-item");
});

test("マッチを直接開いた時、画面が動き始めた後も、題に品の名前が出ていること", async ({
  page,
  world,
}) => {
  const id = await twoItemsMatched(world);

  await page.goto(`${world.origin}/items/proposals/${id}`);
  await page.waitForLoadState("networkidle");

  await expect(page).toHaveTitle("ケトルとのマッチ | swap-item");
});

test("先に読み込んでから時間がたった時、古いカードを出さず、読み直すこと", async ({
  page,
  world,
}) => {
  await twoItemsMatched(world);
  await openList(page, world);
  await world.item({ title: "新しいランタン", owner: "d" });
  await page.clock.setFixedTime(Date.now() + 60_000);

  await nav(page, "スワイプ").click();

  await expect(page.locator("[data-place=top]").getByRole("heading")).toHaveText("新しいランタン");
});

test("渡す品が出せなくなっていた時、「選び直す」で選べる品に替わること", async ({
  page,
  world,
  swipe,
}) => {
  await world.login();
  await world.item({ title: "文庫本" });
  await world.item({ title: "ケトル", owner: "b" });
  await swipe.open();
  await page.route("**/items/swipe/decisions", (route) => route.fulfill({ status: 404 }), {
    times: 1,
  });
  await swipe.throwCard(170);
  const restarted = page.waitForEvent("load");

  await page.getByRole("button", { name: "選び直す" }).click();

  await restarted;
  await expect(swipe.title()).toHaveText("ケトル");
});

test("品の説明にHTMLが含まれる時、文字として出て、スクリプトとして動かないこと", async ({
  page,
  world,
}) => {
  await world.login();
  await world.item({ title: "文庫本" });
  const attack = "</script><script>document.documentElement.dataset.attacked=1</script>";
  await world.item({ title: attack, owner: "b" });

  await page.goto(world.origin + "/items/swipe");

  await expect(page.locator("[data-place=top]").getByRole("heading")).toHaveText(attack);
  await expect(page.locator("html")).not.toHaveAttribute("data-attacked");
});

test.describe("JavaScriptが使えない時", () => {
  test.use({ javaScriptEnabled: false });

  test("マッチの内容を読み、確認してから決められること", async ({ page, world }) => {
    const id = await twoItemsMatched(world);
    await page.goto(`${world.origin}/items/proposals/${id}`);

    await page.getByRole("button", { name: /交換する$/u }).click();
    const decide = page.getByRole("dialog").getByRole("button", { name: "交換する" });
    await expect(decide).toBeVisible();
    await page.waitForTimeout(600);
    await decide.click({ force: true });

    await expect(page.getByRole("heading", { name: "相手の返事待ちです" })).toBeVisible();
  });
});
