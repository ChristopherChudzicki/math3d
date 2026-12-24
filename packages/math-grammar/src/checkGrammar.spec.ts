import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import {
  checkGrammar,
  GRAMMAR_WORDS,
  MAX_DEPTH,
  MAX_LENGTH,
} from "./checkGrammar.ts";
import { ACCEPTED, REFUSED } from "./examples.ts";
import grammar from "./generated/grammar.json";

const R = String.raw;

type Rule = {
  name: string;
  expression: { alternatives?: { value: string }[] };
};

/** The names a rule of the grammar lists, as written there. */
const namesOf = (rule: string): string[] =>
  (grammar.rules as Rule[])
    .find(({ name }) => name === rule)
    ?.expression.alternatives?.map(({ value }) => value) ?? [];
const FUNCTIONS = namesOf("FunctionName");
const SYMBOLS = namesOf("SymbolName");

describe.each(Object.entries(ACCEPTED))("accepts %s", (_what, texts) => {
  test.each(texts)('"%s"', (text) => {
    expect(checkGrammar(text)).toEqual({ ok: true });
  });
});

describe.each(Object.entries(REFUSED))("refuses %s", (_what, texts) => {
  test.each(texts)('"%s"', (text) => {
    expect(checkGrammar(text)).toMatchObject({ ok: false, reason: "grammar" });
  });
});

test.each([
  [R`a+\foo`, 2],
  [R`1\,2`, 1],
  [R`\frac{1}`, 8],
  [R`\operatorname{\mathrm{abs}}(x)`, 27],
  [R`\pi 2`, 3],
])(
  "the offset in %s is %i: a command's start, a character, the end, what a `!` refused, and not where a lookahead stopped",
  (text, offset) => {
    expect(checkGrammar(text)).toEqual({
      ok: false,
      reason: "grammar",
      offset,
    });
  },
);

describe("the command table", () => {
  test("ADR-0014 quotes the size of each list of names", () => {
    const adr = readFileSync(
      new URL(
        "../../../docs/adr/0014-grammar-for-stored-math.md",
        import.meta.url,
      ),
      "utf8",
    );
    expect(adr).toContain(`one of ${FUNCTIONS.length} names`);
    expect(adr).toContain(`one of ${SYMBOLS.length} other names`);
  });

  // A name listed before a longer one it starts (ge before geq) would keep
  // the longer one from being read.
  test("every name is read", () => {
    const unread = [...FUNCTIONS, ...SYMBOLS].filter(
      (name) => !checkGrammar(`\\${name}`).ok,
    );
    expect(unread).toEqual([]);
  });

  test("GRAMMAR_WORDS has a command, a listed name and an environment, and no other word", () => {
    const words = ["frac", "sin", "cases", "nabla"];
    expect(words.filter((word) => GRAMMAR_WORDS.has(word))).toEqual([
      "frac",
      "sin",
      "cases",
    ]);
  });

  test.each(["sin", "pi"])(
    "\\%s ends before a letter after a space, a digit and a subscript, and not inside a longer name",
    (name) => {
      expect(checkGrammar(`x\\${name} y`).ok).toBe(true);
      expect(checkGrammar(`\\${name}2`).ok).toBe(true);
      expect(checkGrammar(`\\${name}_1`).ok).toBe(true);
      expect(checkGrammar(`\\${name}Z`).ok).toBe(false);
    },
  );
});

test.each([
  ["a+é", 2],
  // Not the command before it, which the grammar would refuse.
  [R`\foo+é`, 5],
  // Not the length limit, which counts another unit in another language.
  ["😀".repeat(MAX_LENGTH), 0],
])(
  "a character outside ASCII is refused before anything else: %s at %i",
  (text, offset) => {
    expect(checkGrammar(text)).toEqual({
      ok: false,
      reason: "non-ascii",
      offset,
    });
  },
);

describe("limits", () => {
  test("text at the length limit is read, and one character more is not", () => {
    expect(checkGrammar("1".repeat(MAX_LENGTH)).ok).toBe(true);
    expect(checkGrammar("1".repeat(MAX_LENGTH + 1))).toEqual({
      ok: false,
      reason: "length",
      offset: MAX_LENGTH,
    });
  });

  const nested = (open: string, close: string, levels: number) =>
    `${open.repeat(levels)}x${close.repeat(levels)}`;

  test.each([
    [R`\left(`, R`\right)`, 0],
    ["x^{", "}", 2],
  ])("%s nests to the depth limit, and no deeper", (open, close, tokenAt) => {
    expect(checkGrammar(nested(open, close, MAX_DEPTH)).ok).toBe(true);
    expect(checkGrammar(nested(open, close, MAX_DEPTH + 1))).toEqual({
      ok: false,
      reason: "depth",
      offset: MAX_DEPTH * open.length + tokenAt,
    });
  });

  // A limit, not a goal: the braces of an environment's name count while they
  // are open, so `cases` nests one level less than a fence does.
  test("cases nest to one less than the depth limit", () => {
    const [open, close] = [R`\begin{cases}1&`, R`\end{cases}`];
    expect(checkGrammar(nested(open, close, MAX_DEPTH - 1)).ok).toBe(true);
    expect(checkGrammar(nested(open, close, MAX_DEPTH))).toMatchObject({
      reason: "depth",
    });
  });

  test.each(["x^{2}", R`\left(x\right)`, R`\begin{cases}1&2\end{cases}`])(
    "%s side by side is not nesting",
    (group) => {
      expect(checkGrammar(group.repeat(MAX_DEPTH + 1)).ok).toBe(true);
    },
  );

  test("an escaped brace and a plain bracket open no group", () => {
    expect(checkGrammar(R`\{`.repeat(MAX_DEPTH + 1)).ok).toBe(true);
    expect(checkGrammar("(".repeat(MAX_DEPTH + 1)).ok).toBe(true);
  });

  test("fences far past the depth limit are refused, not a stack overflow", () => {
    expect(checkGrammar(R`\left(`.repeat(8_000))).toMatchObject({
      reason: "depth",
    });
  });
});
