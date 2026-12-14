import { matchesGlob } from "node:path";

export type Checklist = { path: string; name: string; appliesTo: Array<string> };

// Read `name` and the `applies_to` list from a checklist's front matter.
// The checklists use this one shape, so a YAML parser is not needed.
export function parseChecklist(path: string, content: string): Checklist | null {
  const frontMatter = /^---\n([\s\S]*?)\n---/u.exec(content)?.[1];
  if (frontMatter === undefined) {
    return null;
  }
  const name = /^name:\s*(.+)$/mu.exec(frontMatter)?.[1]?.trim() ?? path;
  const list = /^applies_to:\n((?:\s+-\s.*\n?)+)/mu.exec(frontMatter)?.[1] ?? "";
  const appliesTo = [...list.matchAll(/^\s+-\s*["']?(.+?)["']?\s*$/gmu)].flatMap(([, glob]) =>
    glob === undefined ? [] : [glob],
  );
  return appliesTo.length ? { path, name, appliesTo } : null;
}

// Each checklist paired with the changed files it covers, omitting those that cover none.
export function selectChecklists(checklists: Array<Checklist>, changed: Array<string>) {
  return checklists.flatMap((checklist) => {
    const files = changed.filter((file) =>
      checklist.appliesTo.some((glob) => matchesGlob(file, glob)),
    );
    return files.length ? [{ ...checklist, files }] : [];
  });
}
