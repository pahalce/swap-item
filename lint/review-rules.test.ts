import { RuleTester } from "vite-plus/lint/plugins-dev";
import { describe, it } from "vite-plus/test";
import { rules } from "./review-rules.ts";

RuleTester.describe = describe;
RuleTester.it = it;
const tester = new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } });

tester.run("ドメインの非同期処理", rules["no-async-domain"], {
  valid: [
    {
      name: "状態と入力から結果を返す関数の時、指摘しないこと",
      code: "export function review(current: Capture, now: number) { return current; }",
    },
  ],
  invalid: [
    {
      name: "awaitを含むasync関数の時、関数と待機の両方を指摘すること",
      code: "export async function review(store: Store) { return await store.find(); }",
      errors: [{ messageId: "async" }, { messageId: "async" }],
    },
    {
      name: "asyncのアロー関数の時、指摘すること",
      code: "export const load = async () => 1;",
      errors: [{ messageId: "async" }],
    },
  ],
});

tester.run("モジュール内の文面", rules["no-user-text"], {
  valid: [
    {
      name: "エラーコードを返す時、指摘しないこと",
      code: 'export const failed = () => err("item_not_found");',
    },
    {
      name: "日本語がコメントだけにある時、指摘しないこと",
      code: "// 交換済みの品は変更できない\nexport const maxActiveItems = 20;",
    },
  ],
  invalid: [
    {
      name: "日本語の文字列を返す時、指摘すること",
      code: 'export const failed = () => ({ message: "変更できる品がありません" });',
      errors: [{ messageId: "text" }],
    },
    {
      name: "日本語を含むテンプレート文字列を組み立てる時、指摘すること",
      code: "export const reason = (tags: string[]) => `希望条件「${tags.join()}」に合います`;",
      errors: [{ messageId: "text" }, { messageId: "text" }],
    },
  ],
});

tester.run("値がない状態の表し方", rules["no-optional-nullable"], {
  valid: [
    { name: "nullableだけの時、指摘しないこと", code: "const title = nullable(string());" },
    { name: "optionalだけの時、指摘しないこと", code: "const limit = optional(number());" },
  ],
  invalid: [
    {
      name: "optionalの中にnullableがある時、指摘すること",
      code: "const title = optional(nullable(string()));",
      errors: [{ messageId: "nested" }],
    },
    {
      name: "nullableの中にoptionalがある時、指摘すること",
      code: "const title = nullable(optional(string()));",
      errors: [{ messageId: "nested" }],
    },
  ],
});

tester.run("失敗の返し方", rules["no-error-object"], {
  valid: [
    {
      name: "okとerrorを持つResultを返す時、指摘しないこと",
      code: "export const err = (error: string) => ({ ok: false, error });",
    },
    {
      name: "HTTPの応答本文にerrorを入れる時、指摘しないこと",
      code: "const reply = (c: Context, error: string) => c.json({ error }, 401);",
    },
  ],
  invalid: [
    {
      name: "errorの有無で失敗を判定する時、指摘すること",
      code: 'const failed = (result: object) => "error" in result;',
      errors: [{ messageId: "probe" }],
    },
    {
      name: "errorだけのオブジェクトをreturnする時、指摘すること",
      code: 'function remove() { return { error: "item_not_found" }; }',
      errors: [{ messageId: "literal" }],
    },
    {
      name: "アロー関数がerrorだけのオブジェクトを返す時、指摘すること",
      code: 'const remove = () => ({ error: "item_not_found" });',
      errors: [{ messageId: "literal" }],
    },
  ],
});

tester.run("型アサーション", rules["no-type-assertion"], {
  valid: [
    { name: "as constの時、指摘しないこと", code: 'const status = { kind: "draft" } as const;' },
    {
      name: "検証前の値をunknownにする時、指摘しないこと",
      code: "const tags = JSON.parse(row.tags) as unknown;",
    },
  ],
  invalid: [
    {
      name: "ブランド型へアサーションする時、指摘すること",
      code: "const id = row.id as ItemId;",
      errors: [{ messageId: "assertion" }],
    },
    {
      name: "unknownを経由して別の型にする時、外側のアサーションを指摘すること",
      code: "const item = (row as unknown) as Item;",
      errors: [{ messageId: "assertion" }],
    },
  ],
});

tester.run("コメント", rules["no-comments"], {
  valid: [
    { name: "コードだけの時、指摘しないこと", code: "export const maxActiveItems = 20;" },
    {
      name: "URLやMIMEタイプを含む文字列の時、指摘しないこと",
      code: 'export const page = `<a href="https://example.com"><input accept="video/*"></a>`;',
    },
  ],
  invalid: [
    {
      name: "行コメントの時、指摘すること",
      code: "// 上限\nexport const maxActiveItems = 20;",
      errors: [{ messageId: "comment" }],
    },
    {
      name: "ブロックコメントの時、指摘すること",
      code: "/** 上限 */\nexport const maxActiveItems = 20;",
      errors: [{ messageId: "comment" }],
    },
    {
      name: "テンプレート文字列に埋め込んだHTMLにコメントがある時、指摘すること",
      code: "export const page = `<main><!-- 見出し --></main>`;",
      errors: [{ messageId: "comment" }],
    },
  ],
});
