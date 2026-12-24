// @vitest-environment jsdom
import { beforeAll, describe, expect, test } from "vitest";
import { checkGrammar } from "./checkGrammar.ts";
import { ACCEPTED } from "./examples.ts";
import generateTexts from "./test_util/generateTexts.ts";
import mountRewriter from "./test_util/mountRewriter.ts";

const R = String.raw;

/** What MathLive writes back for `text` when the whole field is its own. */
let rewrite: (text: string) => string;

beforeAll(async () => {
  rewrite = await mountRewriter();
});

describe("MathLive's rewrite of text in the grammar stays in the grammar", () => {
  test.each(Object.values(ACCEPTED).flat())('"%s"', (text) => {
    const written = rewrite(text);
    expect(checkGrammar(written), written).toEqual({ ok: true });
    expect(rewrite(written)).toBe(written);
  });

  test("20,000 texts written by the grammar", { timeout: 30_000 }, () => {
    const outside = generateTexts(20_000, 1)
      .map((text) => ({ text, written: rewrite(text) }))
      .filter(({ written }) => !checkGrammar(written).ok);
    expect(outside.slice(0, 5)).toEqual([]);
  });
});

// ADR-0014's examples of what the grammar keeps out. A row that stops
// failing here means MathLive no longer rewrites it, and its restriction
// may be able to go.
test.each([
  ["x y", "xy"],
  [R`\sin(a(b))`, R`\sin(ab))`],
  [R`\sqrt(x^2+y^2)`, R`\sqrt{(}x^2+y^2)`],
  [R`\left\lbrack1,2\right\rbrack*2`, R`\left\lbrack1,2\right.2`],
])("MathLive rewrites %s, outside the grammar, as %s", (text, written) => {
  expect(rewrite(text)).toBe(written);
});
