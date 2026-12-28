import { expect, test } from "./world.ts";
import type { World } from "./world.ts";

const longerThanDoubleTapMs = 550;

async function bookAndKettle(world: World) {
  await world.login();
  const book = await world.item({ title: "文庫本" });
  const kettle = await world.item({ title: "ケトル", owner: "b" });
  return { book, kettle, url: `${world.origin}/items/${kettle}` };
}

test("ほかの人の品のリンクを開いた時、キーボードだけで「ほしい」に入れ、マッチの画面まで進めること", async ({
  page,
  world,
}) => {
  const { book, kettle, url } = await bookAndKettle(world);
  await world.like(kettle, book);
  await page.goto(url);
  const want = page.getByRole("button", { name: "ほしい", exact: true });
  await expect(page.getByText("相手はあなたの品がほしい")).toBeVisible();
  await expect(want.and(page.locator(":not([inert])"))).toBeVisible();

  await test.step("押すと、その場でマッチする", async () => {
    await want.press("Enter");

    await expect(page.getByRole("heading", { name: "マッチしました" })).toBeVisible();
    expect(await world.likes()).toEqual(["ケトル"]);
  });

  await test.step("後で決めることにしても、開き直したページからマッチへ進める", async () => {
    await page.reload();
    await page.getByRole("link", { name: "交換するか決める" }).press("Enter");

    await expect(page.getByRole("heading", { name: "この交換でどうですか？" })).toBeVisible();
  });

  await test.step("ブラウザで戻ると、品のページに今の状態が出る", async () => {
    await page.goBack();

    await expect(page.getByRole("heading", { name: "マッチしています" })).toBeVisible();
  });
});

test("2つ目の品で「ほしい」に入れた時、その品のままスワイプへ進み、入れた品はもう出ないこと", async ({
  page,
  world,
}) => {
  const { book, url } = await bookAndKettle(world);
  await world.item({ title: "ランプ" });
  await world.item({ title: "ギター", owner: "c" });
  await page.route("**/items/swipe/decisions", async (route) => {
    await page.waitForTimeout(800);
    await route.continue();
  });
  await page.goto(url);
  await page.getByRole("combobox").click();
  await expect(page.getByRole("option", { name: "文庫本" })).toBeVisible();
  await page.waitForTimeout(longerThanDoubleTapMs);
  await page.getByRole("option", { name: "文庫本" }).click();
  await page.getByRole("button", { name: "ほしい", exact: true }).click();

  await test.step("送っている間に移っても、入れた品は出ない", async () => {
    const cards = page.getByRole("group", { name: "ほしい品を選ぶカード" });
    await page.getByRole("link", { name: "スワイプ", exact: true }).click();

    await expect(cards.getByRole("heading", { name: "ギター" })).toBeVisible();
    await expect(cards.getByRole("heading", { name: "ケトル" })).toBeHidden();
    expect(await world.likes()).toEqual(["ケトル"]);
  });

  await test.step("結果から進むと、渡す品が引き継がれる", async () => {
    await page.goto(url);
    await page.getByRole("link", { name: "スワイプで探す" }).click();

    await expect(page).toHaveURL(new RegExp(`item=${book}`, "u"));
    await expect(page.getByRole("combobox", { name: "渡す品 文庫本" })).toBeVisible();
  });
});

test("品のページを開いている間に品の公開が終わった時、押すと、もう見られないと分かること", async ({
  page,
  world,
}) => {
  const { kettle, url } = await bookAndKettle(world);
  await page.goto(url);
  await world.hide(kettle);

  await page.getByRole("button", { name: "ほしい", exact: true }).click();

  await expect(page.getByRole("heading", { name: "この品は見られません" })).toBeFocused();
  expect(await world.likes()).toEqual([]);
});

test("品のページを開いている間にログインが切れた時、ログインの後に同じ品へ戻れること", async ({
  page,
  world,
}) => {
  const { url } = await bookAndKettle(world);
  await page.goto(url);
  await world.endSessions();

  await page.getByRole("button", { name: "ほしい", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("ログインの有効期限が切れました");
  await page.waitForTimeout(longerThanDoubleTapMs);
  await page.getByRole("button", { name: "ログイン", exact: true }).click();

  const signIn = page.getByRole("link", { name: "Googleでログイン" });
  await expect(signIn).toHaveAttribute(
    "href",
    `/login/google?${new URLSearchParams({ return: new URL(url).pathname }).toString()}`,
  );
  expect(await world.likes()).toEqual([]);
});

test("説明が長い品を開いた時、下まで動かさなくても「ほしい」を押せること", async ({
  page,
  world,
}) => {
  await world.login();
  await world.item({ title: "文庫本" });
  const kettle = await world.item({
    title: "ケトル",
    owner: "b",
    description: "使った回数や傷の様子です。\n".repeat(60),
  });
  await page.goto(`${world.origin}/items/${kettle}`);

  await expect(page.getByRole("button", { name: "ほしい", exact: true })).toBeInViewport({
    ratio: 1,
  });
});
