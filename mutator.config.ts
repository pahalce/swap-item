import { defineConfig } from "@mizchi/mutator";

const mostlySchemaDeclarations = ["StringLiteral", "ObjectLiteral"];

export default defineConfig({
  include: ["src/modules/*/domain.ts"],
  vitestConfig: "vitest.domain.config.ts",
  excludedMutators: mostlySchemaDeclarations,
});
