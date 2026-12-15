import { describe, expect, it } from "vite-plus/test";
import { readKey } from "./key.ts";

const key = "0123456789abcdef".repeat(4);

describe("貼り付けた鍵の確認", () => {
  it.each([
    ["Muse用の鍵", key],
    ["ChatGPT用の接続URL", `https://swap-item.example/mcp/${key}`],
    ["前後に空白や改行が付いた鍵", `  ${key}\n`],
  ])("%s を貼り付けた時、前後の空白を除いた値が送信対象になること", (_, input) => {
    // Act
    const result = readKey(input);

    // Assert
    expect(result).toEqual({ ok: true, value: input.trim() });
  });

  it.each(["", "   \n"])("何も入力していない時（%j）、未入力として扱われること", (input) => {
    // Act
    const result = readKey(input);

    // Assert
    expect(result).toEqual({ ok: false, error: "empty" });
  });

  it.each([
    ["63文字の鍵", key.slice(1)],
    ["大文字を含む鍵", key.toUpperCase()],
    ["鍵の後ろに文字が続く値", key + "x"],
    ["/mcp/ を含まないURL", `https://swap-item.example/${key}`],
    ["利用者ID（UUID）", "3f2b8c1e-5d4a-4c9b-8e7f-1a2b3c4d5e6f"],
  ])("%s を貼り付けた時、形式違いとして扱われること", (_, input) => {
    // Act
    const result = readKey(input);

    // Assert
    expect(result).toEqual({ ok: false, error: "malformed" });
  });
});
