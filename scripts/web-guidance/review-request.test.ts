import { describe, expect, it } from "vite-plus/test";
import { changedLinesIn, nextRequest } from "./review-request.ts";

const linesOf = (file: string, count: number) =>
  Array.from({ length: count }, (_, index) => `${file}:+${index}行目`);

describe("差分から読み取る変更", () => {
  it("変更・追加・削除したファイルが混ざる時、空行を除く変更行をファイル名と合わせて返すこと", () => {
    const diff = [
      "diff --git a/web/a.css b/web/a.css",
      "--- a/web/a.css",
      "+++ b/web/a.css",
      "@@ -1 +1,2 @@ h1 {",
      "-color: red;",
      "+color: blue;",
      "+",
      "diff --git a/web/new.ts b/web/new.ts",
      "--- /dev/null",
      "+++ b/web/new.ts",
      "@@ -0,0 +1 @@",
      "+++count;",
      "diff --git a/web/old.ts b/web/old.ts",
      "--- a/web/old.ts",
      "+++ /dev/null",
      "@@ -1 +0,0 @@",
      "-gone();",
    ].join("\n");

    const lines = changedLinesIn(diff);

    expect(lines).toEqual([
      "web/a.css:-color: red;",
      "web/a.css:+color: blue;",
      "web/new.ts:+++count;",
      "web/old.ts:-gone();",
    ]);
  });
});

describe("レビューの依頼", () => {
  it("まだ依頼していない変更が10行ある時、対象のファイルを挙げて依頼すること", () => {
    const next = nextRequest(linesOf("web/a.css", 10), null, false);

    expect(next?.reason).toContain("- web/a.css");
  });

  it("まだ依頼していない変更が9行だけの時、依頼しないこと", () => {
    const next = nextRequest(linesOf("web/a.css", 9), null, false);

    expect(next).toBeNull();
  });

  it("依頼した後に変更が増えない時、同じ変更では依頼しないこと", () => {
    const lines = linesOf("web/a.css", 10);
    const first = nextRequest(lines, null, false);

    const second = nextRequest(lines, first?.request ?? null, false);

    expect(second).toBeNull();
  });

  it("依頼した後に別の変更が10行増えた時、増えたファイルだけを挙げて依頼すること", () => {
    const reviewed = linesOf("web/a.css", 10);
    const first = nextRequest(reviewed, null, false);

    const second = nextRequest(
      [...reviewed, ...linesOf("web/b.css", 10)],
      first?.request ?? null,
      false,
    );

    expect(second?.reason).toContain("- web/b.css");
    expect(second?.reason).not.toContain("web/a.css");
  });

  it("レビューを受けて直した時、その修正では依頼し直さないこと", () => {
    const first = nextRequest(linesOf("web/a.css", 10), null, false);
    const fixed = linesOf("web/a.css", 30);

    const afterFix = nextRequest(fixed, first?.request ?? null, true);
    const later = nextRequest(fixed, afterFix?.request ?? null, false);

    expect(afterFix?.reason).toBeNull();
    expect(later).toBeNull();
  });
});
