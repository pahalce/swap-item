import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import { memoryLocation } from "wouter/memory-location";
import { catalogItem, ownItem } from "@/testing/render.tsx";
import { fakeServer } from "@/testing/server.ts";
import { App } from "./App.tsx";
import "@/shared/ui/global.css";

const key = "a".repeat(64);
const keyLabel = "ChatGPT用の接続URL または Muse用の鍵";
const goods = {
  key,
  catalog: [
    catalogItem({
      id: "camera",
      title: "フィルムカメラ",
      description: "動作確認済みのカメラ",
      tags: ["カメラ"],
    }),
  ],
  inventory: [
    ownItem({
      id: "watch",
      title: "腕時計",
      tags: ["時計"],
      status: "listed",
      criteria: [["カメラ"]],
    }),
  ],
};

async function open(path: string, server: ReturnType<typeof fakeServer>) {
  const memory = memoryLocation({ path, record: true });
  const screen = await render(<App http={server.http} location={memory} />);
  return { screen, location: () => memory.history.at(-1) };
}

describe("ログインとログアウト", () => {
  it("ログインしていない時、正しい鍵でログインすると開いていたページが表示されること", async () => {
    // Arrange
    const { screen } = await open("/items/mine", fakeServer(goods));
    await expect
      .element(screen.getByRole("navigation", { name: "メイン" }))
      .not.toBeInTheDocument();

    // Act
    await screen.getByLabelText(keyLabel).fill(key);
    await screen.getByRole("button", { name: "ログイン" }).click();

    // Assert
    await expect.element(screen.getByRole("heading", { name: "腕時計" })).toBeVisible();
    await expect
      .element(screen.getByRole("link", { name: "自分の商品" }))
      .toHaveAttribute("aria-current", "page");
  });

  it("登録されていない鍵でログインした時、ログインできず理由が表示されること", async () => {
    // Arrange
    const { screen } = await open("/items", fakeServer(goods));

    // Act
    await screen.getByLabelText(keyLabel).fill("b".repeat(64));
    await screen.getByRole("button", { name: "ログイン" }).click();

    // Assert
    await expect.element(screen.getByLabelText(keyLabel)).toHaveAttribute("aria-invalid", "true");
    await expect
      .element(screen.getByRole("heading", { name: "フィルムカメラ" }))
      .not.toBeInTheDocument();
  });

  it("ログイン中にログアウトを押した時、ログイン画面に戻り商品が見えなくなること", async () => {
    // Arrange
    const { screen } = await open("/items", fakeServer({ ...goods, signedIn: true }));
    await expect.element(screen.getByRole("heading", { name: "フィルムカメラ" })).toBeVisible();

    // Act
    await screen.getByRole("button", { name: "ログアウト" }).click();

    // Assert
    await expect.element(screen.getByLabelText(keyLabel)).toBeVisible();
    await expect
      .element(screen.getByRole("heading", { name: "フィルムカメラ" }))
      .not.toBeInTheDocument();
  });

  it("操作の途中でセッションが切れた時、次の読み込みでログイン画面に切り替わること", async () => {
    // Arrange
    const server = fakeServer({ ...goods, signedIn: true });
    const { screen } = await open("/items", server);
    await expect.element(screen.getByRole("heading", { name: "フィルムカメラ" })).toBeVisible();
    server.expire();

    // Act
    await screen.getByRole("link", { name: "自分の商品" }).click();

    // Assert
    await expect.element(screen.getByLabelText(keyLabel)).toBeVisible();
    await expect
      .element(screen.getByRole("navigation", { name: "メイン" }))
      .not.toBeInTheDocument();
  });
});

describe("ページの移動", () => {
  it("みんなの商品を見ている時、自分の商品のタブを押すと画面とURLが切り替わること", async () => {
    // Arrange
    const { screen, location } = await open("/items", fakeServer({ ...goods, signedIn: true }));

    // Act
    await screen.getByRole("link", { name: "自分の商品" }).click();

    // Assert
    await expect.element(screen.getByRole("heading", { name: "腕時計" })).toBeVisible();
    expect(location()).toBe("/items/mine");
    await expect
      .element(screen.getByRole("link", { name: "みんなの商品" }))
      .not.toHaveAttribute("aria-current");
  });

  it("存在しないページを開いた時、みんなの商品に移ること", async () => {
    // Act
    const { screen, location } = await open(
      "/items/unknown",
      fakeServer({ ...goods, signedIn: true }),
    );

    // Assert
    await expect.element(screen.getByRole("heading", { name: "フィルムカメラ" })).toBeVisible();
    expect(location()).toBe("/items");
  });

  it("提案された品の動画ページを開いた時、その動画が再生できること", async () => {
    // Arrange
    const server = fakeServer({
      ...goods,
      signedIn: true,
      videos: { camera: "/items/videos/camera" },
    });

    // Act
    const { screen } = await open("/items/watch/camera", server);

    // Assert
    await expect
      .element(screen.getByLabelText("交換相手の品の動画"))
      .toHaveAttribute("src", "/items/videos/camera");
  });

  it("自分が受け取らない品の動画ページを開いた時、閲覧できないと表示されること", async () => {
    // Act
    const { screen } = await open("/items/watch/other", fakeServer({ ...goods, signedIn: true }));

    // Assert
    await expect
      .element(screen.getByRole("heading", { name: "この動画は閲覧できません" }))
      .toBeVisible();
  });

  it("キーボードで操作する時、最初のTabで本文へ移動するリンクに届くこと", async () => {
    // Arrange
    const { screen } = await open("/items", fakeServer({ ...goods, signedIn: true }));
    await expect.element(screen.getByRole("heading", { name: "フィルムカメラ" })).toBeVisible();

    // Act
    await userEvent.tab();

    // Assert
    await expect.element(screen.getByRole("link", { name: "本文へ移動" })).toHaveFocus();
    await expect.element(screen.getByRole("link", { name: "本文へ移動" })).toBeInViewport();
  });
});

describe("画面幅ごとのレイアウト", () => {
  it.for([
    {
      name: "スマホの幅の時、メインのタブが画面の下に出て横にはみ出さないこと",
      width: 390,
      height: 844,
      bottom: true,
    },
    {
      name: "パソコンの幅の時、メインのタブが画面の上に出て横にはみ出さないこと",
      width: 1280,
      height: 800,
      bottom: false,
    },
  ])("$name", async ({ width, height, bottom }) => {
    // Arrange
    await page.viewport(width, height);

    // Act
    const { screen } = await open("/items", fakeServer({ ...goods, signedIn: true }));
    await expect.element(screen.getByRole("heading", { name: "フィルムカメラ" })).toBeVisible();

    // Assert
    const tabs = screen
      .getByRole("navigation", { name: "メイン" })
      .element()
      .getBoundingClientRect();
    expect(tabs.top > height / 2).toBe(bottom);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    await expect.element(screen.getByRole("button", { name: "ログアウト" })).toBeVisible();
  });
});
