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
    // Arrange
    const content =
      '---\nname: 永続化\napplies_to:\n  - "src/adapters/outbound/**"\n  - "migrations/**"\n---\n\n# 本文\n';

    // Act
    const checklist = parseChecklist("docs/review/persistence.md", content);

    // Assert
    expect(checklist).toEqual(persistence);
  });

  it("front matterがない文書の時、チェックリストとして扱わないこと", () => {
    // Arrange
    const content = "# レビューチェックリスト\n\n使い方の説明\n";

    // Act
    const checklist = parseChecklist("docs/review/README.md", content);

    // Assert
    expect(checklist).toBeNull();
  });
});

describe("変更に応じたチェックリストの選択", () => {
  it("ドメインとマイグレーションを変更した時、それぞれのチェックリストと該当ファイルだけを返すこと", () => {
    // Arrange
    const changed = ["src/modules/item/domain.ts", "migrations/0010_x.sql", "README.md"];

    // Act
    const selected = selectChecklists([domain, persistence], changed);

    // Assert
    expect(selected).toEqual([
      { ...domain, files: ["src/modules/item/domain.ts"] },
      { ...persistence, files: ["migrations/0010_x.sql"] },
    ]);
  });

  it("モジュールのdomain.ts以外を変更した時、ドメインのチェックリストを選ばないこと", () => {
    // Arrange
    const changed = ["src/modules/item/application.ts", "src/modules/item/domain.test.ts"];

    // Act
    const selected = selectChecklists([domain], changed);

    // Assert
    expect(selected).toEqual([]);
  });

  it("どのパターンにも当たらない変更の時、何も選ばないこと", () => {
    // Arrange
    const changed = ["docs/architecture.md", "package.json"];

    // Act
    const selected = selectChecklists([domain, persistence], changed);

    // Assert
    expect(selected).toEqual([]);
  });
});
