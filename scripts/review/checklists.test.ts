import { readFileSync } from "node:fs";
import { describe, expect, it } from "vite-plus/test";
import { parseChecklist, selectChecklists } from "./checklists.ts";

const domain = {
  path: "docs/review/domain.md",
  name: "ドメイン",
  appliesTo: ["src/modules/*/domain.ts"],
};
const persistence = {
  path: "docs/review/persistence.md",
  name: "永続化",
  appliesTo: ["src/adapters/outbound/**", "migrations/**"],
};

describe("チェックリストの対象パスの読み取り", () => {
  it("front matterにnameとapplies_toがある時、名前とパターンの一覧を返すこと", () => {
    const content =
      '---\nname: 永続化\napplies_to:\n  - "src/adapters/outbound/**"\n  - "migrations/**"\n---\n\n# 本文\n';

    const checklist = parseChecklist("docs/review/persistence.md", content);

    expect(checklist).toEqual(persistence);
  });

  it("front matterがない文書の時、チェックリストとして扱わないこと", () => {
    const content = "# レビューチェックリスト\n\n使い方の説明\n";

    const checklist = parseChecklist("docs/review/README.md", content);

    expect(checklist).toBeNull();
  });
});

describe("変更に応じたチェックリストの選択", () => {
  it("ドメインとマイグレーションを変更した時、それぞれのチェックリストと該当ファイルだけを返すこと", () => {
    const changed = ["src/modules/item/domain.ts", "migrations/0010_x.sql", "README.md"];

    const selected = selectChecklists([domain, persistence], changed);

    expect(selected).toEqual([
      { ...domain, files: ["src/modules/item/domain.ts"] },
      { ...persistence, files: ["migrations/0010_x.sql"] },
    ]);
  });

  it("モジュールのdomain.ts以外を変更した時、ドメインのチェックリストを選ばないこと", () => {
    const changed = ["src/modules/item/application.ts", "src/modules/item/domain.test.ts"];

    const selected = selectChecklists([domain], changed);

    expect(selected).toEqual([]);
  });

  it.each([
    { name: "E2Eのシナリオ", file: "e2e/swipe.spec.ts" },
    { name: "ストーリー", file: "web/screens/swipe/drag.stories.tsx" },
  ])("$name だけを変更した時、テストのチェックリストを選ぶこと", ({ file }) => {
    const path = "docs/review/tests.md";
    const tests = parseChecklist(path, readFileSync(path, "utf8"));

    const selected = selectChecklists(tests ? [tests] : [], [file]);

    expect(selected).toMatchObject([{ path, files: [file] }]);
  });
});
