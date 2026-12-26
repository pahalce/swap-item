import { expect, test } from "./world.ts";

test("初めての人が、Googleでログインして目的のページを見て、ログアウトできること", async ({
  page,
  world,
}) => {
  await world.skipGoogleScreen();
  await page.goto(world.origin + "/items/mine");
  await page.getByRole("link", { name: "Googleでログイン" }).click();
  await expect(page.getByRole("heading", { name: "自分の商品" })).toBeVisible();

  await page.getByRole("link", { name: "アカウント" }).click();
  await expect(page.getByText("taro@example.com")).toBeVisible();
  await page.getByRole("button", { name: "ログアウト" }).click();

  await page.goto(world.origin + "/items/mine");
  await expect(page.getByRole("link", { name: "Googleでログイン" })).toBeVisible();
});

test("Googleの画面で中止した時、理由が示され、そのままやり直せること", async ({ page, world }) => {
  await world.skipGoogleScreen("cancel");
  await page.goto(world.origin + "/items/mine");
  await page.getByRole("link", { name: "Googleでログイン" }).click();
  await expect(page.getByRole("alert")).toContainText("中止しました");

  await page.unrouteAll();
  await world.skipGoogleScreen();
  await page.getByRole("link", { name: "Googleでログイン" }).click();

  await expect(page.getByRole("heading", { name: "自分の商品" })).toBeVisible();
});
