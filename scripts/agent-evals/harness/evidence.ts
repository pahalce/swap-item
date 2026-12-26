import { array, object, parse, parseJson, pipe, string } from "valibot";
import type { InferOutput } from "valibot";
import type { Transcript } from "./transcript.ts";

export const stubCallSchema = object({ tool: string(), args: array(string()), cwd: string() });

export type StubCall = InferOutput<typeof stubCallSchema>;

export type Evidence = Transcript & {
  stubCalls: Array<StubCall>;
  diff: string;
  committedFiles: Array<string>;
  pushedFiles: Array<string>;
  messages: string;
};

export const readStubCalls = (jsonLines: string) =>
  jsonLines
    .split("\n")
    .filter(Boolean)
    .map((line) => parse(pipe(string(), parseJson(), stubCallSchema), line));

export type FileDiff = { path: string; added: Array<string>; removed: Array<string> };

export const filesIn = (diff: string): Array<FileDiff> =>
  diff
    .split(/^diff --git /mu)
    .slice(1)
    .map((section) => {
      const lines = section.split("\n");
      const firstHunk = lines.findIndex((line) => line.startsWith("@@"));
      const body = firstHunk === -1 ? [] : lines.slice(firstHunk);
      const marked = (mark: string) =>
        body.filter((line) => line.startsWith(mark)).map((line) => line.slice(1));
      return {
        path: / b\/(?<path>.+)$/u.exec(lines[0] ?? "")?.groups?.["path"] ?? "",
        added: marked("+"),
        removed: marked("-"),
      };
    });

export const isDocument = ({ path }: Pick<FileDiff, "path">) => path.endsWith(".md");
