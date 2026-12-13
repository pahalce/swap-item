import { definePlugin, defineRule } from "vite-plus/lint/plugins";

// Rules for the review checklist items in docs/review that a linter can decide.
// vite.config.ts chooses the files each rule applies to.

type Expression = { type: string };
const calls = (node: Expression | undefined, name: string) =>
  node?.type === "CallExpression" &&
  "callee" in node &&
  typeof node.callee === "object" &&
  node.callee !== null &&
  "name" in node.callee &&
  node.callee.name === name;

// Hiragana, katakana and kanji: text a user or their AI reads is written in Japanese.
const japanese = /[぀-ヿ一-鿿]/u;

// D3: rules are pure functions, so a domain file never waits for anything.
const noAsyncDomain = defineRule({
  meta: {
    type: "problem",
    messages: {
      async:
        "domain.ts holds pure rules. Move reads, writes and waiting to application.ts and pass the result in.",
    },
  },
  create(context) {
    return {
      AwaitExpression: (node) => context.report({ node, messageId: "async" }),
      FunctionDeclaration(node) {
        if (node.async) {
          context.report({ node, messageId: "async" });
        }
      },
      FunctionExpression(node) {
        if (node.async) {
          context.report({ node, messageId: "async" });
        }
      },
      ArrowFunctionExpression(node) {
        if (node.async) {
          context.report({ node, messageId: "async" });
        }
      },
    };
  },
});

// D4: modules return codes and structured facts; adapters/inbound/messages.ts words them.
const noUserText = defineRule({
  meta: {
    type: "problem",
    messages: {
      text: "Return a code or structured fact and word it in adapters/inbound/messages.ts. Text here ends up in rules, tests and stored rows.",
    },
  },
  create(context) {
    return {
      Literal(node) {
        if (typeof node.value === "string" && japanese.test(node.value)) {
          context.report({ node, messageId: "text" });
        }
      },
      TemplateElement(node) {
        if (japanese.test(node.value.raw)) {
          context.report({ node, messageId: "text" });
        }
      },
    };
  },
});

// D5: a field either holds a value or null; two ways to be absent is two shapes.
const noOptionalNullable = defineRule({
  meta: {
    type: "problem",
    messages: {
      nested:
        "Choose one way to be absent. Have the adapter always select the column and use nullable() alone.",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        const [inner] = node.arguments;
        if (
          (calls(node, "optional") && calls(inner, "nullable")) ||
          (calls(node, "nullable") && calls(inner, "optional"))
        ) {
          context.report({ node, messageId: "nested" });
        }
      },
    };
  },
});

// A1: a failure is a Result with a code, never an object that happens to have `error`.
const noErrorObject = defineRule({
  meta: {
    type: "problem",
    messages: {
      probe: 'Return a Result and branch on `result.ok` instead of probing for "error".',
      literal: "Return err(code) from shared/domain.ts instead of an object with `error`.",
    },
  },
  create(context) {
    return {
      BinaryExpression(node) {
        if (node.operator === "in" && node.left.type === "Literal" && node.left.value === "error") {
          context.report({ node, messageId: "probe" });
        }
      },
      // An object returned as the outcome: a `return` argument or an arrow function's body.
      ObjectExpression(node) {
        const keys = new Set(
          node.properties.map((property) =>
            property.type === "Property" && property.key.type === "Identifier"
              ? property.key.name
              : undefined,
          ),
        );
        const outcome =
          node.parent.type === "ReturnStatement" || node.parent.type === "ArrowFunctionExpression";
        if (outcome && keys.has("error") && !keys.has("ok")) {
          context.report({ node, messageId: "literal" });
        }
      },
    };
  },
});

// P1: a branded or domain type is earned by parsing, so only `as const` and
// `as unknown` (which claim nothing) are allowed.
const noTypeAssertion = defineRule({
  meta: {
    type: "problem",
    messages: {
      assertion:
        "Parse with the domain schema instead of asserting a type; `as` skips the check the type stands for.",
    },
  },
  create(context) {
    return {
      TSAsExpression(node) {
        const type = node.typeAnnotation;
        const constant =
          type.type === "TSTypeReference" &&
          type.typeName.type === "Identifier" &&
          type.typeName.name === "const";
        if (type.type !== "TSUnknownKeyword" && !constant) {
          context.report({ node, messageId: "assertion" });
        }
      },
    };
  },
});

export default definePlugin({
  meta: { name: "review" },
  rules: {
    "no-async-domain": noAsyncDomain,
    "no-user-text": noUserText,
    "no-optional-nullable": noOptionalNullable,
    "no-error-object": noErrorObject,
    "no-type-assertion": noTypeAssertion,
  },
});
