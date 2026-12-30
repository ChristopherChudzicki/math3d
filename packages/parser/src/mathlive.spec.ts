// @vitest-environment jsdom
import { expect, test } from "vitest";
import {
  ACCEPTED,
  generateTexts,
  mountRewriter,
} from "@math3d/math-grammar/test_util";
import nodeText from "./nodeText";
import { latexParser } from "./parsers";

const ERROR = "an error";

/** `text` as the parser reads it: mathjs's own text for the tree. */
const reading = (text: string): string => {
  try {
    return nodeText(latexParser.parse(text));
  } catch {
    return ERROR;
  }
};

const TEXTS = [
  // MathLive writes `x^{y}`: a rule that looks at what a `cases` follows could
  // read the two apart.
  String.raw`1/x^y\begin{cases}3&x>0\end{cases}`,
  ...Object.values(ACCEPTED).flat(),
  ...generateTexts(5_000, 1),
];

const CONSTRUCTS = [
  ...Array.from("+/,<^_"),
  ...["cdot", "frac", "sqrt", "left(", "lbrace", "begin"].map((c) => `\\${c}`),
];

// ADR-0014's test 1, with math-grammar's own mathlive.spec.ts: editing a field
// rewrites its text, which must not change what it means.
test(
  "text in the grammar and MathLive's rewrite of it parse the same",
  { timeout: 30_000 },
  async () => {
    const rewrite = await mountRewriter();
    const rows = TEXTS.map((text) => {
      const written = rewrite(text);
      return { text, written, as: reading(text), then: reading(written) };
    });
    expect(rows.filter(({ as, then }) => as !== then).slice(0, 5)).toEqual([]);
    // Two errors compare equal, so the test means little unless many texts with
    // each of these parse, and MathLive changes them.
    const telling = rows.filter(
      ({ text, written, as }) => text !== written && as !== ERROR,
    );
    CONSTRUCTS.forEach((construct) => {
      const having = telling.filter(({ text }) => text.includes(construct));
      expect(having.length, construct).toBeGreaterThan(10);
    });
  },
);
