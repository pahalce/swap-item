import { describe, expect, it } from "vite-plus/test";
import { itemHeading, itemMedia, itemSummary } from "./item.ts";

describe("品の見出し", () => {
  it.each([
    ["題名がある", { title: "文庫本", description: "表紙に傷", tags: ["本"] }, "文庫本"],
    ["題名がなく説明がある", { title: null, description: "表紙に傷", tags: ["本"] }, "表紙に傷"],
    ["題名も説明もない", { title: null, description: null, tags: ["本", "小説"] }, "本・小説"],
  ])("%s 時、見出しが「%s」…の順で選ばれること", (_, item, expected) => {
    // Act / Assert
    expect(itemHeading(item)).toBe(expected);
  });

  it("題名がある時、説明が見出しの下に表示されること", () => {
    // Act / Assert
    expect(itemSummary({ title: "文庫本", description: "表紙に傷" })).toBe("表紙に傷");
  });

  it("題名がなく説明が見出しになっている時、同じ説明が繰り返されないこと", () => {
    // Act / Assert
    expect(itemSummary({ title: null, description: "表紙に傷" })).toBeNull();
  });
});

describe("品の画像", () => {
  it("動画と写真の両方がある時、動画が表示されること", () => {
    // Act
    const media = itemMedia({ video: "/items/videos/1", photo: "/items/photos/1" });

    // Assert
    expect(media).toEqual({ kind: "video", src: "/items/videos/1" });
  });

  it("写真だけがある時、写真が表示されること", () => {
    // Act
    const media = itemMedia({ video: null, photo: "/items/photos/1" });

    // Assert
    expect(media).toEqual({ kind: "photo", src: "/items/photos/1" });
  });

  it("動画も写真もない時、画像なしとして扱われること", () => {
    // Act
    const media = itemMedia({ video: null, photo: null });

    // Assert
    expect(media).toEqual({ kind: "none" });
  });
});
