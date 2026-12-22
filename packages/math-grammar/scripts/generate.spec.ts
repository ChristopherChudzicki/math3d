import { readFileSync } from "node:fs";
import { relative } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { generated } from "./generate.ts";

const REPO = fileURLToPath(new URL("../../..", import.meta.url));
const STALE =
  "Stale: run `yarn workspace @math3d/math-grammar generate` and commit the result.";

test.each(
  Object.entries(generated()).map(([path, text]) => ({
    file: relative(REPO, path),
    path,
    text,
  })),
)("$file is what grammar.peggy gives", ({ file, path, text }) => {
  expect(readFileSync(path, "utf8") === text, `${file}: ${STALE}`).toBe(true);
});

test("ADR-0014 prints grammar.peggy as it is", () => {
  const read = (path: string) =>
    readFileSync(new URL(path, import.meta.url), "utf8");
  const adr = read("../../../docs/adr/0014-grammar-for-stored-math.md");
  expect(
    /```peggy\n([^]*?)```/.exec(adr)?.[1],
    "Copy grammar.peggy into the ADR's `peggy` block.",
  ).toBe(read("../grammar.peggy"));
});
