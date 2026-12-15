import { describe, expect, it, vi } from "vite-plus/test";
import type { Api } from "@/data/api.tsx";
import type { OwnItem } from "@/domain/item.ts";
import type { MatchingReport } from "@/domain/report.ts";
import { ok } from "@/shared/lib/result.ts";
import { fakeApi, ownItem, renderAt } from "@/testing/render.tsx";
import { InventoryPage } from "./InventoryPage.tsx";

const quiet = { searching: 0, drafts: 0, unanswered: 0, waiting: 0, exchanged: 0 };

function open(items: Array<OwnItem>, report: MatchingReport = null) {
  return renderAt(
    "/items/mine",
    fakeApi({
      items: {
        inventory: () => Promise.resolve(ok(items)),
        report: () => Promise.resolve(ok(report)),
      },
    }),
    <InventoryPage />,
  );
}

describe("自分の商品の表示", () => {
  it.for([
    { status: "draft", label: "条件未設定" },
    { status: "private", label: "探索対象 · 検索非公開" },
    { status: "listed", label: "探索対象 · 検索公開中" },
    { status: "exchanged", label: "交換済み" },
  ] as const)(
    "状態が「$status」の商品がある時、「$label」と表示されること",
    async ({ status, label }) => {
      // Arrange
      const item = ownItem({ id: "a", title: "腕時計", status });

      // Act
      const { screen } = await open([item]);

      // Assert
      await expect
        .element(screen.getByRole("article").getByText(label, { exact: true }))
        .toBeVisible();
    },
  );

  it("探索条件が複数ある商品がある時、同時に求めるタグは＋で、別案は「または」で区切って表示されること", async () => {
    // Arrange
    const item = ownItem({
      id: "a",
      title: "腕時計",
      status: "listed",
      preference: "カメラか自転車がほしい",
      criteria: [["カメラ", "美品"], ["自転車"]],
    });

    // Act
    const { screen } = await open([item]);

    // Assert
    const card = screen.getByRole("article");
    await expect.element(card.getByText("カメラ ＋ 美品")).toBeVisible();
    await expect.element(card.getByText("または")).toBeVisible();
    await expect.element(card.getByText("自転車", { exact: true })).toBeVisible();
    await expect.element(card.getByText("カメラか自転車がほしい")).toBeVisible();
  });

  it("条件未設定の商品がある時、探索条件は未設定と表示されること", async () => {
    // Arrange
    const item = ownItem({ id: "a", title: "腕時計", status: "draft" });

    // Act
    const { screen } = await open([item]);

    // Assert
    await expect.element(screen.getByText(/^未設定/u)).toBeVisible();
  });

  it("商品が1件もない時、チャットからの登録方法が案内されレポートは表示されないこと", async () => {
    // Arrange
    const report = vi.fn<Api["items"]["report"]>();

    // Act
    const { screen } = await renderAt(
      "/items/mine",
      fakeApi({ items: { inventory: () => Promise.resolve(ok([])), report } }),
      <InventoryPage />,
    );

    // Assert
    await expect
      .element(screen.getByRole("heading", { name: "まだ商品がありません" }))
      .toBeVisible();
    await expect
      .element(screen.getByRole("link", { name: "使い方を見る" }))
      .toHaveAttribute("href", "/guide");
    await expect
      .element(screen.getByRole("heading", { name: "マッチングレポート" }))
      .not.toBeInTheDocument();
    expect(report).not.toHaveBeenCalled();
  });

  it("読み込みに失敗した時、再読み込みを押すと商品が表示されること", async () => {
    // Arrange
    const inventory = vi
      .fn<Api["items"]["inventory"]>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(ok([ownItem({ id: "a", title: "腕時計" })]));
    const { screen } = await renderAt(
      "/items/mine",
      fakeApi({ items: { inventory, report: () => Promise.resolve(ok(null)) } }),
      <InventoryPage />,
    );

    // Act
    await screen.getByRole("button", { name: "もう一度読み込む" }).click();

    // Assert
    await expect.element(screen.getByRole("heading", { name: "腕時計" })).toBeVisible();
  });
});

describe("マッチングレポート", () => {
  it.for([
    {
      name: "あなたの回答待ちがある",
      counts: { unanswered: 1, waiting: 2, searching: 3 },
      advice: /確認が必要な提案があります/u,
    },
    {
      name: "相手の回答待ちだけがある",
      counts: { waiting: 2, searching: 3 },
      advice: /あなたは承認済みです/u,
    },
    { name: "探索対象だけがある", counts: { searching: 3 }, advice: /回答待ちの提案はありません/u },
    { name: "探索対象がない", counts: { exchanged: 1 }, advice: /探索対象の品はありません/u },
  ])("$name 時、次にすることが案内されること", async ({ counts, advice }) => {
    // Arrange
    const report = { checkedAt: Date.UTC(2026, 0, 1, 3, 0), ...quiet, ...counts };

    // Act
    const { screen } = await open([ownItem({ id: "a", title: "腕時計" })], report);

    // Assert
    const panel = screen.getByRole("region", { name: "マッチングレポート" });
    await expect.element(panel.getByText(advice)).toBeVisible();
  });

  it("集計済みのレポートがある時、件数と日本時間の集計時刻が表示されること", async () => {
    // Arrange
    const report = { ...quiet, checkedAt: Date.UTC(2026, 0, 1, 3, 5), searching: 4, drafts: 1 };

    // Act
    const { screen } = await open([ownItem({ id: "a", title: "腕時計" })], report);

    // Assert
    const panel = screen.getByRole("region", { name: "マッチングレポート" });
    await expect
      .element(panel.getByText("2026/01/01 12:05（日本時間）集計 · 15分ごと"))
      .toBeVisible();
    await expect.element(panel.getByRole("definition").first()).toHaveTextContent("4 件");
    await expect.element(panel.getByText(/条件未設定の品は探索が始まっていません/u)).toBeVisible();
  });

  it("まだ一度も集計されていない時、初回の集計待ちと表示されること", async () => {
    // Act
    const { screen } = await open([ownItem({ id: "a", title: "腕時計" })], null);

    // Assert
    await expect.element(screen.getByText(/初回の集計を待っています/u)).toBeVisible();
  });
});
