import { describe, expect, test } from "vitest";
import { checkGrammar, MAX_DEPTH, MAX_LENGTH } from "./checkGrammar";
import { ACCEPTED, REFUSED } from "./examples";
import grammar from "./generated/grammar.json";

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
  test.each(texts)("%s", (text) => {
    expect(checkGrammar(text)).toEqual({ ok: true });
  });
});

describe.each(Object.entries(REFUSED))("refuses %s", (_what, texts) => {
  test.each(texts)("%s", (text) => {
    expect(checkGrammar(text)).toMatchObject({ ok: false, reason: "grammar" });
  });
});

test.each([
  [String.raw`a+\foo`, 2],
  [String.raw`\frac{1}`, 8],
  [String.raw`\sin(x)`, 4],
])(
  "the offset in %s is %i: a command's start, a character, or the end",
  (text, offset) => {
    expect(checkGrammar(text)).toEqual({
      ok: false,
      reason: "grammar",
      offset,
    });
  },
);

// The grammar refuses each by what follows a command, and Peggy reports an
// earlier token.
test.each([
  [String.raw`\operatorname{abs}(x)`, 18],
  [String.raw`\operatorname{\mathrm{abs}}(x)`, 27],
  [String.raw`\text{a}\text{b}+1`, 8],
  [String.raw`2*\pi*x`, 5],
])(
  "the offset in %s is %i, at the token the grammar refuses",
  (text, offset) => {
    expect(checkGrammar(text)).toMatchObject({ ok: false, offset });
  },
);

describe("the command table", () => {
  // The ADR's table of rules quotes these counts.
  test("has 21 functions and 80 symbols", () => {
    expect(FUNCTIONS).toHaveLength(21);
    expect(SYMBOLS).toHaveLength(80);
  });

  // A name listed before a longer one it starts (ge before geq) would keep
  // the longer one from being read.
  test("every name is read", () => {
    const unread = [...FUNCTIONS, ...SYMBOLS].filter(
      (name) => !checkGrammar(`\\${name}`).ok,
    );
    expect(unread).toEqual([]);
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

describe("limits", () => {
  test("text at the length limit is read, and one character more is not", () => {
    expect(checkGrammar("1".repeat(MAX_LENGTH)).ok).toBe(true);
    expect(checkGrammar("1".repeat(MAX_LENGTH + 1))).toEqual({
      ok: false,
      reason: "length",
      offset: MAX_LENGTH,
    });
  });

  const nested = (levels: number) =>
    `${String.raw`\left(`.repeat(levels)}x${String.raw`\right)`.repeat(levels)}`;

  test("groups nested to the depth limit are read, and one more is not", () => {
    expect(checkGrammar(nested(MAX_DEPTH)).ok).toBe(true);
    expect(checkGrammar(nested(MAX_DEPTH + 1))).toEqual({
      ok: false,
      reason: "depth",
      offset: MAX_DEPTH * String.raw`\left(`.length,
    });
  });

  test("an escaped brace and a plain bracket open no group", () => {
    expect(checkGrammar(String.raw`\{`.repeat(MAX_DEPTH + 1)).ok).toBe(true);
    expect(checkGrammar("(".repeat(MAX_DEPTH + 1)).ok).toBe(true);
  });

  test("text far past the depth limit is refused, not a stack overflow", () => {
    expect(checkGrammar("{".repeat(20_000))).toMatchObject({ reason: "depth" });
  });
});
