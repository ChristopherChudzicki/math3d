import { readFileSync } from "node:fs";
import { relative } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { diagrams } from "./diagrams";
import { generated } from "./generate";

const REPO = fileURLToPath(new URL("../../..", import.meta.url));

const written = (script: string, files: Record<string, string>) =>
  Object.entries(files).map(([path, text]) => ({
    path,
    file: relative(REPO, path),
    text,
    script,
  }));

test.each([
  ...written("generate", generated()),
  ...written("diagrams", diagrams()),
])("$file is what grammar.peggy gives", ({ path, text, script }) => {
  expect(
    readFileSync(path, "utf8") === text,
    `Stale: run \`yarn workspace @math3d/math-grammar ${script}\` and commit the result.`,
  ).toBe(true);
});

test("ADR-0014 prints grammar.peggy as it is", () => {
  const read = (path: string) =>
    readFileSync(new URL(path, import.meta.url), "utf8");
  const adr = read("../../../docs/adr/0014-grammar-for-stored-math.md");
  expect(/```peggy\n([^]*?)```/.exec(adr)?.[1]).toBe(read("../grammar.peggy"));
});
