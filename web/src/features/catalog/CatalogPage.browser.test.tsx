import { describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";
import type { Api } from "@/data/api.tsx";
import { ok } from "@/shared/lib/result.ts";
import { catalogItem, emptyCatalog, fakeApi, renderAt } from "@/testing/render.tsx";
import { CatalogPage } from "./CatalogPage.tsx";

type Catalog = Api["items"]["catalog"];

function page(count: number, hasNext: boolean, offset = 0) {
  const items = Array.from({ length: count }, (_, index) =>
    catalogItem({
      id: `item-${offset + index}`,
      title: `品物${offset + index + 1}`,
      tags: ["雑貨"],
    }),
  );
  return ok({ items, offset, limit: 12, hasNext });
}
function open(path: string, catalog: Catalog) {
  return renderAt(path, fakeApi({ items: { catalog } }), <CatalogPage path="/items" />);
}

describe("みんなの商品の表示", () => {
  it("題名・説明・タグ・写真のある商品がある時、それぞれがカードに表示されること", async () => {
    // Arrange
    const item = catalogItem({
      id: "camera",
      title: "フィルムカメラ",
      description: "動作確認済み",
      photo: "/seed/camera.jpg",
      tags: ["カメラ", "美品"],
    });

    // Act
    const { screen } = await open("/items", () =>
      Promise.resolve(ok({ items: [item], offset: 0, limit: 12, hasNext: false })),
    );

    // Assert
    const card = screen.getByRole("article");
    await expect.element(card.getByRole("heading", { name: "フィルムカメラ" })).toBeVisible();
    await expect.element(card.getByText("動作確認済み")).toBeVisible();
    await expect.element(card.getByRole("img", { name: "フィルムカメラの写真" })).toBeVisible();
    await expect.element(card.getByText("カメラ", { exact: true })).toBeVisible();
    await expect.element(card.getByText("美品")).toBeVisible();
  });

  it("動画のある商品がある時、写真の代わりに再生できる動画が表示されること", async () => {
    // Arrange
    const item = catalogItem({
      id: "book",
      title: "文庫本",
      video: "/items/videos/book",
      photo: "/p.jpg",
    });

    // Act
    const { screen } = await open("/items", () =>
      Promise.resolve(ok({ items: [item], offset: 0, limit: 12, hasNext: false })),
    );

    // Assert
    await expect.element(screen.getByLabelText("文庫本の動画")).toHaveAttribute("controls");
    await expect.element(screen.getByRole("img")).not.toBeInTheDocument();
  });

  it("画像のない既存商品がある時、説明が見出しになり画像未登録と表示されること", async () => {
    // Arrange
    const item = catalogItem({ id: "old", description: "古い商品", tags: ["雑貨"] });

    // Act
    const { screen } = await open("/items", () =>
      Promise.resolve(ok({ items: [item], offset: 0, limit: 12, hasNext: false })),
    );

    // Assert
    await expect.element(screen.getByRole("heading", { name: "古い商品" })).toBeVisible();
    await expect.element(screen.getByText("画像未登録")).toBeVisible();
  });

  it("説明にHTMLのタグが含まれる時、文字としてそのまま表示されること", async () => {
    // Arrange
    const item = catalogItem({ id: "x", description: "相手の品<script>alert(1)</script>" });

    // Act
    const { screen } = await open("/items", () =>
      Promise.resolve(ok({ items: [item], offset: 0, limit: 12, hasNext: false })),
    );

    // Assert
    await expect
      .element(screen.getByRole("heading", { name: "相手の品<script>alert(1)</script>" }))
      .toBeVisible();
  });

  it("商品を読み込んでいる間、読み込み中であることが伝わること", async () => {
    // Arrange
    const loading = Promise.withResolvers<Awaited<ReturnType<Catalog>>>();

    // Act
    const { screen } = await open("/items", () => loading.promise);

    // Assert
    await expect
      .element(screen.getByLabelText("商品を読み込んでいます"))
      .toHaveAttribute("aria-busy", "true");
    loading.resolve(page(1, false));
    await expect.element(screen.getByRole("heading", { name: "品物1" })).toBeVisible();
  });

  it("公開中の商品が1件もない時、まだ商品がないことが表示されること", async () => {
    // Act
    const { screen } = await open("/items", emptyCatalog);

    // Assert
    await expect
      .element(screen.getByRole("heading", { name: "表示できる商品がまだありません" }))
      .toBeVisible();
  });

  it("読み込みに失敗した時、再読み込みを押すと商品が表示されること", async () => {
    // Arrange
    const catalog = vi
      .fn<Catalog>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(page(1, false));
    const { screen } = await open("/items", catalog);
    await expect
      .element(screen.getByRole("alert").getByText("商品を読み込めませんでした"))
      .toBeVisible();

    // Act
    await screen.getByRole("button", { name: "もう一度読み込む" }).click();

    // Assert
    await expect.element(screen.getByRole("heading", { name: "品物1" })).toBeVisible();
  });
});

describe("商品の検索", () => {
  it("検索語を入力して検索した時、その語の先頭ページを取得しURLに検索語が入ること", async () => {
    // Arrange
    const catalog = vi.fn<Catalog>().mockResolvedValue(page(1, false));
    const { screen, location } = await open("/items?offset=12", catalog);

    // Act
    await screen.getByRole("searchbox", { name: "説明・タグで検索" }).fill(" カメラ ");
    await screen.getByRole("button", { name: "検索", exact: true }).click();

    // Assert
    await expect.element(screen.getByRole("status")).toHaveTextContent("「カメラ」の検索結果");
    expect(catalog).toHaveBeenLastCalledWith("カメラ", 0);
    expect(location()).toBe("/items?q=%E3%82%AB%E3%83%A1%E3%83%A9");
  });

  it("検索語を入力してEnterを押した時、検索が実行されること", async () => {
    // Arrange
    const catalog = vi.fn<Catalog>().mockResolvedValue(page(1, false));
    const { screen } = await open("/items", catalog);

    // Act
    await screen.getByRole("searchbox").fill("本");
    await userEvent.keyboard("{Enter}");

    // Assert
    await expect.poll(() => catalog.mock.lastCall).toEqual(["本", 0]);
  });

  it("検索語つきのURLを開いた時、検索欄にその語が入った状態で結果が表示されること", async () => {
    // Arrange
    const catalog = vi.fn<Catalog>().mockResolvedValue(page(2, false));

    // Act
    const { screen } = await open("/items?q=%E6%9C%AC", catalog);

    // Assert
    await expect.element(screen.getByRole("searchbox")).toHaveValue("本");
    expect(catalog).toHaveBeenCalledWith("本", 0);
  });

  it("検索結果が0件の時、検索を解除すると全商品の一覧に戻ること", async () => {
    // Arrange
    const catalog = vi.fn<Catalog>((query) =>
      query ? emptyCatalog() : Promise.resolve(page(3, false)),
    );
    const { screen, location } = await open("/items?q=zzz", catalog);
    await expect
      .element(screen.getByRole("heading", { name: "該当する商品がありません" }))
      .toBeVisible();

    // Act
    await screen.getByRole("button", { name: "検索を解除" }).click();

    // Assert
    await expect.element(screen.getByRole("heading", { name: "品物3" })).toBeVisible();
    await expect.element(screen.getByRole("searchbox")).toHaveValue("");
    expect(location()).toBe("/items");
  });

  it("検索中に検索欄の×を押した時、検索が解除されること", async () => {
    // Arrange
    const catalog = vi.fn<Catalog>().mockResolvedValue(page(1, false));
    const { screen, location } = await open("/items?q=%E6%9C%AC", catalog);

    // Act
    await screen.getByRole("button", { name: "検索語を消す" }).click();

    // Assert
    await expect.poll(location).toBe("/items");
    expect(catalog).toHaveBeenLastCalledWith("", 0);
  });
});

describe("ページ送り", () => {
  it("次のページがある先頭ページの時、次のページへ進むと続きを取得し前のページへ戻れること", async () => {
    // Arrange
    const catalog = vi.fn<Catalog>((_, offset) =>
      Promise.resolve(page(offset ? 1 : 12, offset === 0, offset)),
    );
    const { screen, location } = await open("/items?q=book", catalog);
    await expect.element(screen.getByRole("heading", { name: "品物12" })).toBeVisible();
    await expect.element(screen.getByRole("link", { name: "前のページ" })).not.toBeInTheDocument();

    // Act
    await screen.getByRole("link", { name: "次のページ" }).click();

    // Assert
    await expect.element(screen.getByRole("heading", { name: "品物13" })).toBeVisible();
    expect(location()).toBe("/items?q=book&offset=12");
    await expect.element(screen.getByText("2ページ")).toBeVisible();
    await expect
      .element(screen.getByRole("link", { name: "前のページ" }))
      .toHaveAttribute("href", "/items?q=book");
    await expect.element(screen.getByRole("link", { name: "次のページ" })).not.toBeInTheDocument();
  });

  it("1ページに収まる件数の時、ページ送りが表示されないこと", async () => {
    // Act
    const { screen } = await open("/items", () => Promise.resolve(page(3, false)));

    // Assert
    await expect.element(screen.getByRole("heading", { name: "品物3" })).toBeVisible();
    await expect
      .element(screen.getByRole("navigation", { name: "ページ" }))
      .not.toBeInTheDocument();
  });
});
