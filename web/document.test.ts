import { readFileSync } from "node:fs";
import { expect, test } from "vite-plus/test";
import { themeColor } from "./document.ts";

test("ブラウザの枠の色を決めた時、画面の背景と同じ色になること", () => {
  const tokens = readFileSync(new URL("tokens.css", import.meta.url), "utf8");

  const paper = /--color-paper: (?<color>[^;]+);/u.exec(tokens)?.groups?.color;

  expect(themeColor).toBe(paper);
});
