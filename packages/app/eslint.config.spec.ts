import { ESLint } from "eslint";
import path from "node:path";
import { describe, expect, test, vi } from "vitest";

// A lint rule fails silently: with its plugin, import resolver or options
// broken, every file passes. So each case is code the rule must reject.

// The first case loads the plugins and the app's types.
vi.setConfig({ testTimeout: 60_000 });

const cwd = import.meta.dirname;
const eslint = new ESLint({ cwd });

/** The rules that reject `code` as the contents of the existing file `at`. */
const rulesReported = async (at: string, code: string) => {
  const [result] = await eslint.lintText(`${code}\n`, {
    filePath: path.join(cwd, at),
    warnIgnored: true,
  });
  return result.messages.map((message) => message.ruleId ?? message.message);
};

const imports = (from: string) =>
  `import * as x from "${from}";\nexport { x };`;

const UTIL = "src/util/predicates.ts";
const SPEC = "src/util/ordinal.spec.ts";

test("code that breaks no rule passes", async () => {
  expect(await rulesReported(UTIL, imports("@/config/breakpoints"))).toEqual(
    [],
  );
});

describe("layers (docs/adr/0007, 0009, 0012)", () => {
  test.each([
    ["shared code imports a feature", UTIL, "@/features/library/useDrafts"],
    [
      "a feature imports another",
      "src/features/library/useDrafts.ts",
      "@/features/viewport/search",
    ],
    [
      "a feature imports the app tier",
      "src/features/library/useDrafts.ts",
      "@/app/router",
    ],
    [
      "a renderer imports outside shared/ and spec/",
      "src/features/viewport/three/ThreeViewport.tsx",
      "@/features/viewport/search",
    ],
    ["the worker imports the app", "src/worker/index.ts", "../util/predicates"],
    ["production code imports a test helper", UTIL, "@/test_util"],
    [
      "the app tier imports the router",
      "src/app/useSceneLoader.ts",
      "@/app/router",
    ],
  ])("%s", async (_description, at, from) => {
    expect(await rulesReported(at, imports(from))).toContain(
      "import/no-restricted-paths",
    );
  });
});

describe("restricted imports", () => {
  test.each([
    ["a parent folder by relative path", UTIL, "../config/breakpoints"],
    ["a renderer's library", UTIL, "three"],
    ["a renderer's package, eagerly", UTIL, "@math3d/renderer-three"],
    ["Base UI outside src/ui", UTIL, "@base-ui/react/dialog"],
    ["Iconify's online build", UTIL, "@iconify/react"],
  ])("%s", async (_description, at, from) => {
    expect(await rulesReported(at, imports(from))).toContain(
      "no-restricted-imports",
    );
  });

  test("route state outside the route pages", async () => {
    expect(
      await rulesReported(
        UTIL,
        'import { useSearch } from "@tanstack/react-router";\nexport { useSearch };',
      ),
    ).toEqual(["no-restricted-imports"]);
  });
});

describe("shared rules", () => {
  test.each([
    [
      "import/no-extraneous-dependencies",
      "a package this one doesn't declare",
      UTIL,
      'import type { Node } from "acorn";\nexport type { Node };',
    ],
    [
      "import/no-cycle",
      "a file that imports this one",
      UTIL,
      'export * from "@/util/hooks";',
    ],
    [
      "import/order",
      "a sibling before a package",
      UTIL,
      'import { y } from "./hooks";\nimport { x } from "lodash-es";\nexport { x, y };',
    ],
    [
      "import/extensions",
      "no extension, in a file Node runs directly",
      "vite-plugins/csp/plugin.spec.ts",
      'import { x } from "./plugin";\nexport { x };',
    ],
    [
      "@typescript-eslint/no-floating-promises",
      "a promise nobody handles",
      UTIL,
      "Promise.resolve(1);",
    ],
    [
      "react-hooks/rules-of-hooks",
      "a conditional hook",
      "src/ui/Alert/Alert.tsx",
      'import { useState } from "react";\nexport const useX = (on: boolean) => {\n  if (on) useState(0);\n};',
    ],
    [
      "@eslint-react/dom-no-missing-button-type",
      "a button without a type",
      "src/ui/Alert/Alert.tsx",
      "export const X = () => <button>x</button>;",
    ],
    [
      "jsx-a11y/alt-text",
      "an image without alt text",
      "src/ui/Alert/Alert.tsx",
      'export const X = () => <img src="x.png" />;',
    ],
    [
      "testing-library/no-node-access",
      "DOM traversal in a spec",
      SPEC,
      'import { screen } from "@testing-library/react";\nexport const x = screen.getByText("x").parentElement;',
    ],
  ])("%s: %s", async (rule, _description, at, code) => {
    expect(await rulesReported(at, code)).toContain(rule);
  });
});
