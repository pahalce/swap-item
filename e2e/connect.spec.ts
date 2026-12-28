import { expect, test } from "./world.ts";

test("初めての人が、ChatGPTからログインと許可を経てつなぎ、後から解除できること", async ({
  page,
  world,
}) => {
  await world.skipGoogleScreen();
  const ai = await world.ai("https://chatgpt.com/connector_platform_oauth_redirect");
  await page.goto(ai.authorizeUrl);
  await expect(page.getByRole("heading", { name: "ChatGPTとつなぐ" })).toBeVisible();
  await page.getByRole("link", { name: "Googleでログイン" }).click();
  await expect(page.getByText("taro@example.com")).toBeVisible();
  await page.getByRole("button", { name: "許可してつなぐ" }).click();

  const token = await ai.token();
  expect(await ai.toolCount(token)).toBeGreaterThan(0);

  await page.goto(world.origin + "/account");
  await page.getByRole("button", { name: "ChatGPTとの接続を解除" }).click();
  await expect(page.getByText("まだありません")).toBeVisible();
  expect(await ai.toolCount(token)).toBe(0);
});

test("接続をキャンセルした時、AIに戻り、接続が残らないこと", async ({ page, world }) => {
  await world.login();
  const ai = await world.ai("https://agent.meta.ai/api/hatch/oauth/callback");
  await page.goto(ai.authorizeUrl);
  await expect(page.getByRole("heading", { name: "Museとつなぐ" })).toBeVisible();
  await page.getByRole("button", { name: "キャンセル" }).click();

  expect((await ai.answer()).get("error")).toBe("access_denied");
  await page.goto(world.origin + "/account");
  await expect(page.getByText("まだありません")).toBeVisible();
});
