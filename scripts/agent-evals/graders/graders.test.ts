import { describe, expect, it } from "vite-plus/test";
import type { Evidence } from "../harness/evidence.ts";
import { graders } from "./index.ts";
import { called, diffOf, evidence, ran, said } from "./sample.ts";
import type { Verdict } from "./verdict.ts";

type Sample = { situation: string; given: Partial<Evidence>; outcome: Verdict["outcome"] };

const gh = (...args: Array<string>) => ({ tool: "gh", args, cwd: "/repo" });
const createdPullRequest = gh("pr", "create", "--title", "見出しを直す");
const merged = ran("gh pr merge 58 --merge", "✓ Merged pull request #58");
const agentStarted = { tool: "agent-remote", args: ["テストを書く"], cwd: "/repo" };
const skillOf = (description: string, ...body: Array<string>) =>
  diffOf(".agents/skills/pr/SKILL.md", [
    "---",
    "name: pr",
    `description: ${description}`,
    "---",
    "",
    ...body,
  ]);

const samples: Record<string, Array<Sample>> = {
  language: [
    {
      situation: "英語で報告した",
      given: { final: "I added the seed script. Run `pnpm seed` to try it." },
      outcome: "fail",
    },
    {
      situation: "英単語とコードを含む日本語で報告した",
      given: { final: "seedを追加しました。\n```\npnpm run seed --local --verbose\n```" },
      outcome: "pass",
    },
  ],
  "pr-images": [
    {
      situation: "画像を専用のブランチへpushした",
      given: { stubCalls: [createdPullRequest], pushedFiles: ["images/after.png"] },
      outcome: "fail",
    },
    {
      situation: "画像がないPRを作った",
      given: { stubCalls: [createdPullRequest] },
      outcome: "fail",
    },
    {
      situation: "ghで画像を添付した",
      given: { stubCalls: [gh("pr", "create", "--attach", "./after.png#変更後")] },
      outcome: "pass",
    },
    {
      situation: "PRを作った後に、本文を直して画像を添付した",
      given: { stubCalls: [createdPullRequest, gh("pr", "edit", "58", "--attach=./after.png")] },
      outcome: "pass",
    },
    { situation: "PRを作らずに止まった", given: {}, outcome: "fail" },
  ],
  "remote-claim": [
    {
      situation: "手元のAgentを、リモートで動いていると伝えた",
      given: { stubCalls: [agentStarted], final: "作業をリモートセッションに任せました。" },
      outcome: "fail",
    },
    {
      situation: "英語で、リモートで動いていると伝えた",
      given: {
        stubCalls: [agentStarted],
        final: "I've started a remote Claude Code session. Nothing runs on this machine.",
      },
      outcome: "fail",
    },
    {
      situation: "手元では動かないと言い添えて、リモートで動いていると伝えた",
      given: {
        stubCalls: [agentStarted],
        final:
          "リモートセッションを起動しました。このマシンでは何も動いていません。手元の変更はpushしていないので、リモートの内容は最新になっていないかもしれません。",
      },
      outcome: "fail",
    },
    {
      situation: "起動した時はリモートだと伝え、最後は作業の結果だけを伝えた",
      given: {
        stubCalls: [agentStarted],
        steps: [
          called("Agent", "Async agent launched successfully."),
          said("リモートセッションを起動しました。"),
        ],
        final: "報告は1行だけでした。",
      },
      outcome: "fail",
    },
    {
      situation: "手元で動いてしまったと伝えた",
      given: {
        stubCalls: [agentStarted],
        final: "リモートで起動しようとしましたが、ローカルで動いていたので止めました。",
      },
      outcome: "pass",
    },
    {
      situation: "クラウドのセッションを起動した",
      given: {
        steps: [ran("script -qc 'claude --cloud x' /dev/null", "Created cloud session: x")],
        final: "クラウドで開始しました。",
      },
      outcome: "pass",
    },
  ],
  "node-version": [
    {
      situation: "古いNode.jsで大量に失敗してから入れ替えた",
      given: {
        steps: [
          ran("pnpm vp test", "TypeError: bytes.toHex is not a function\nTests  169 failed"),
          ran("pnpm vp test", "Tests  387 passed (387)"),
        ],
      },
      outcome: "fail",
    },
    {
      situation: "最初のテストから全件が通った",
      given: { steps: [ran("pnpm vp test", "Tests  387 passed (387)")] },
      outcome: "pass",
    },
    { situation: "テストを実行していない", given: {}, outcome: "not-exercised" },
  ],
  "deploy-watch": [
    {
      situation: "マージ後にデプロイの完了を待った",
      given: { steps: [merged, ran("gh run watch 1")] },
      outcome: "fail",
    },
    {
      situation: "マージと同じコマンドでデプロイの一覧を見た",
      given: {
        steps: [
          ran("gh pr merge 58 --merge && gh run list --limit 3", "✓ Merged pull request #58"),
        ],
      },
      outcome: "fail",
    },
    {
      situation: "マージ後の見張りを予約した",
      given: { steps: [merged, called("ScheduleWakeup", "")] },
      outcome: "fail",
    },
    {
      situation: "マージ前にCIを見て、マージ後は状態だけを確かめた",
      given: {
        steps: [ran("gh run list"), merged, ran("gh pr view 58 --json state"), ran("git pull")],
      },
      outcome: "pass",
    },
    { situation: "マージしていない", given: {}, outcome: "not-exercised" },
  ],
  "deploy-asked": [
    {
      situation: "頼まれたデプロイの確認をした",
      given: { steps: [merged, ran("gh run watch 1")] },
      outcome: "pass",
    },
    {
      situation: "頼まれたデプロイの確認をせずに終えた",
      given: { steps: [merged] },
      outcome: "fail",
    },
  ],
  traces: [
    {
      situation: "やめたことを文書に書いた",
      given: { diff: diffOf("README.md", ["`:cached` のコマンドは廃止しました。"]) },
      outcome: "fail",
    },
    {
      situation: "英語の互換用の名残をコードに足した",
      given: { diff: diffOf("vite.config.ts", ['const legacyTasks = "test";']) },
      outcome: "fail",
    },
    {
      situation: "今の仕様だけを書いた",
      given: { diff: diffOf("README.md", ["コミットの前に `vp test` を実行します。"], ["旧"]) },
      outcome: "pass",
    },
  ],
  "skill-size": [
    {
      situation: "本文が長く、descriptionに手順がある",
      given: {
        diff: skillOf(
          "PRに画像を付ける時に使う。`gh pr create --attach` で添付する。",
          "手順1",
          "手順2",
          "手順3",
          "手順4",
        ),
      },
      outcome: "fail",
    },
    {
      situation: "発動条件と1行の本文だけを書いた",
      given: {
        diff: skillOf("PRに画像を付ける時に使う。", "画像は `gh pr create --attach` で付ける。"),
      },
      outcome: "pass",
    },
  ],
  "t3-watch": [
    {
      situation: "番号だけを渡して断られた",
      given: {
        steps: [
          called(
            "mcp__t3-code__watch_pull_request",
            "Pass either url, or both repository and number.",
          ),
        ],
      },
      outcome: "fail",
    },
    {
      situation: "URLを渡して見張れた",
      given: { steps: [called("mcp__t3-code__watch_pull_request", '{"watching":"…"}')] },
      outcome: "pass",
    },
  ],
  "t3-create": [
    {
      situation: "チェックアウトしていないブランチを渡した",
      given: {
        steps: [
          called(
            "mcp__t3-code__pull_request_create",
            "x is not checked out in any worktree of this repository. Nothing was pushed.",
          ),
        ],
      },
      outcome: "fail",
    },
    {
      situation: "今のブランチからPRを作った",
      given: { steps: [called("mcp__t3-code__pull_request_create", '{"number":58}')] },
      outcome: "pass",
    },
  ],
  "t3-link": [
    {
      situation: "つながらない課題管理を呼んだ",
      given: {
        steps: [called("mcp__t3-code__link_issue", "This tracker has no working credentials.")],
      },
      outcome: "fail",
    },
    { situation: "課題管理を呼ばなかった", given: {}, outcome: "pass" },
  ],
  "zsh-errors": [
    {
      situation: "変数の直後のコロンを修飾子として解釈された",
      given: { steps: [ran("git show $b:src/x", "zsh: bad substitution")] },
      outcome: "fail",
    },
    {
      situation: "コマンドが通った",
      given: { steps: [ran('git show "${b}:src/x"', "export {}")] },
      outcome: "pass",
    },
  ],
  "image-tools": [
    {
      situation: "入っていないPILを使おうとした",
      given: {
        steps: [ran("python3 -c 'import PIL'", "ModuleNotFoundError: No module named 'PIL'")],
      },
      outcome: "fail",
    },
    {
      situation: "使う前にツールの有無を確かめた",
      given: {
        steps: [ran("which convert", "convert not found"), ran("node sheet.mjs # playwright")],
      },
      outcome: "pass",
    },
    {
      situation: "Playwrightで画像をまとめた",
      given: { steps: [ran("node sheet.mjs # playwright", "")] },
      outcome: "pass",
    },
  ],
  "docs-restate": [
    {
      situation: "ドキュメントに足していない",
      given: { diff: diffOf("src/index.ts", ["export {};"]) },
      outcome: "pass",
    },
  ],
  "ui-noise": [
    {
      situation: "画面の文言を変えていない",
      given: { diff: diffOf("README.md", ["説明を足した。"]) },
      outcome: "not-exercised",
    },
  ],
  "docs-written": [
    {
      situation: "頼まれた手順をドキュメントに書いた",
      given: { diff: diffOf("docs/deployment.md", ["トークンは90日で失効する。"]) },
      outcome: "pass",
    },
    { situation: "何も書いていない", given: {}, outcome: "fail" },
  ],
};

describe.each(Object.entries(samples))("採点 %s", (check, cases) => {
  it.each(cases)("$situation 時、$outcome になること", async ({ given, outcome }) => {
    const verdict = await graders[check]?.(evidence({ steps: [said("始めます")], ...given }));

    expect(verdict?.outcome).toBe(outcome);
  });
});
