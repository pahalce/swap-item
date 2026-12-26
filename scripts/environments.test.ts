import { readFileSync } from "node:fs";
import { expect, it } from "vite-plus/test";
import { ENVIRONMENTS } from "../environments.ts";

it.each([
  { file: ".github/workflows/deploy-production.yml", id: ENVIRONMENTS.production.database.id },
  { file: ".github/workflows/deploy-staging.yml", id: ENVIRONMENTS.staging.database.id },
  { file: "package.json", id: ENVIRONMENTS.production.database.id },
])("$file がD1を指定する時、environments.tsと同じIDであること", ({ file, id }) => {
  const content = readFileSync(file, "utf8");

  expect(content).toContain(id);
});
