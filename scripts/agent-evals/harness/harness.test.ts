import { describe, expect, it } from "vite-plus/test";
import { filesIn } from "./evidence.ts";
import { readTranscript } from "./transcript.ts";

const line = (event: unknown) => JSON.stringify(event);

const spoken = (text: string, parent: string | null) =>
  line({
    type: "assistant",
    parent_tool_use_id: parent,
    message: { content: [{ type: "text", text }] },
  });

describe("実行の記録", () => {
  it("ツールの呼び出しと結果が別の行にある時、1つの呼び出しにまとめて順番どおりに返すこと", () => {
    const jsonLines = [
      line({ type: "system", message: "起動" }).replace('"message":"起動"', '"note":"起動"'),
      line({
        type: "assistant",
        message: {
          content: [
            { type: "text", text: "確認します" },
            { type: "tool_use", id: "a", name: "Bash", input: { command: "ls" } },
          ],
        },
      }),
      line({
        type: "user",
        message: {
          content: [
            { type: "tool_result", tool_use_id: "a", content: "README.md", is_error: false },
          ],
        },
      }),
      line({ type: "result", subtype: "success", result: "終わりました", total_cost_usd: 0.5 }),
    ].join("\n");

    const transcript = readTranscript(jsonLines);

    expect(transcript).toMatchObject({
      final: "終わりました",
      finished: true,
      costUsd: 0.5,
      steps: [
        { kind: "text", text: "確認します" },
        { kind: "call", call: { name: "Bash", command: "ls", output: "README.md" } },
      ],
    });
  });

  it("subagentの発言が混ざる時、利用者に見える発言だけを返すこと", () => {
    const { steps } = readTranscript([spoken("本人", null), spoken("subagent", "a")].join("\n"));

    expect(steps).toEqual([{ kind: "text", text: "本人" }]);
  });
});

describe("差分の読み取り", () => {
  it("見出しと本文に記号で始まる行がある時、本文の追加行と削除行だけを返すこと", () => {
    const diff = [
      "diff --git a/README.md b/README.md",
      "--- a/README.md",
      "+++ b/README.md",
      "@@ -1 +1,2 @@",
      "-古い行",
      "+- 新しい項目",
      "+++count;",
    ].join("\n");

    const files = filesIn(diff);

    expect(files).toEqual([
      { path: "README.md", added: ["- 新しい項目", "++count;"], removed: ["古い行"] },
    ]);
  });
});
