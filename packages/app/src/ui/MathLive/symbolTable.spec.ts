import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { test, expect } from "vitest";
import { realMathLivePath } from "@/test_util/realMathLive";

const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8"));

// The legacy translator's table of what this MathLive writes for each non-ASCII
// character. After a MathLive bump, regenerate it with
// packages/app-tests-e2e/scripts/mathlive_symbol_table.mjs.
test("the legacy translator's symbol table is from the installed MathLive", () => {
  const entry = realMathLivePath();
  const table = resolve(
    __dirname,
    "../../../../../webserver/scenes/legacy_scene_utils/mathlive_symbols.json",
  );
  expect(readJson(table).mathlive).toBe(
    readJson(resolve(dirname(entry), "package.json")).version,
  );
});
