import { describe, expect, it } from "vitest";
import {
  causes,
  changeSignature,
  classify,
  compare,
  dropsLogBase,
  hasPlainBracket,
  outcome,
  rewrittenChars,
} from "./classify";
import type { Edit, StringEntry } from "./io";

const entry = (latex: string): StringEntry => ({
  latex,
  roles: ["expr"],
  scenes: 1,
  weight: 1,
  occurrences: 1,
  fields: {},
  top: [],
});

const edit = (stored: string | null, extra: Partial<Edit> = {}): Edit => ({
  stored,
  inputs: 2,
  value: stored ?? "",
  errors: [],
  caret: "end",
  where: "end",
  settled: true,
  ...extra,
});

describe("compare", () => {
  it.each([
    { original: "x^2", stored: "x^2", roles: ["expr"], expected: "identical" },
    {
      original: "x_a",
      stored: "x_{a}",
      roles: ["expr"],
      expected: "same_parse",
    },
    {
      original: String.raw`\left(a\right)+b`,
      stored: "a+b",
      roles: ["expr"],
      expected: "same_parse",
    },
    {
      original: String.raw`\left(a+b\right)c`,
      stored: "a+bc",
      roles: ["expr"],
      expected: "meaning_change",
    },
    {
      original: "x",
      stored: "y",
      roles: ["param"],
      expected: "meaning_change",
    },
    {
      original: String.raw`\sin\left(\left(a\right)\right)`,
      stored: String.raw`\sin\left(a\right))`,
      roles: ["expr"],
      expected: "breaks_on_edit",
    },
    { original: "x+", stored: "x", roles: ["expr"], expected: "fixed_on_edit" },
    { original: "x+", stored: "x+{}", roles: ["expr"], expected: "both_fail" },
  ] as const)(
    "$original → $stored is $expected",
    ({ original, stored, roles, expected }) => {
      expect(compare(original, stored, [...roles]).class).toBe(expected);
    },
  );

  it("takes the worse class over the string's roles, and names the roles that give it", () => {
    // `ab` → `a\cdot b`: a name becomes a product, and a parameter becomes invalid.
    const product = String.raw`a\cdot b`;
    expect(compare("ab", product, ["expr"]).class).toBe("meaning_change");
    expect(compare("ab", product, ["expr", "param"])).toMatchObject({
      class: "breaks_on_edit",
      roles: ["param"],
    });
    // `2a` is a value but not a name.
    expect(compare("a", "2a", ["expr", "lhs"]).class).toBe("breaks_on_edit");
  });
});

describe("hasPlainBracket", () => {
  it.each([
    ["[0,0,0]", true],
    ["\\lbrack0,0\\rbrack", true],
    ["\\left[0,0\\right]", false],
    ["\\left\\lbrack0,0\\right\\rbrack", false],
    ["\\sqrt[3]{x}", false],
  ])("%s → %s", (latex, expected) => {
    expect(hasPlainBracket(latex)).toBe(expected);
  });
});

describe("changeSignature", () => {
  it("names a change of spaces only", () => {
    expect(changeSignature("[0.5, 1]", "[0.5,1]")).toBe("whitespace");
  });

  it("keeps only the differing part, with numbers written 0", () => {
    expect(changeSignature("2γ+13", "2\\gamma+13")).toBe("γ → \\gamma");
    expect(changeSignature("x_12+y", "x_{12}+y")).toBe("0 → {0}");
  });
});

describe("causes", () => {
  it.each([
    ["2γ", "2\\gamma", "non_ascii"],
    ["γ^(2)", "γ^{(}2)", "unbraced_superscript"],
    ["x^(2)", "x^{(}2)", "unbraced_superscript"],
    ["x^.5", "x^{.}5", "unbraced_superscript"],
    ["\\sin((a))", "\\sin(a))", "paren_dropped"],
    ["a_{1,b}_2", "a_{1,b2}", "double_script"],
    ["e^{-x}^2", "e^{-x2}", "double_script"],
    ["x_{i}_{j}+ab", "x_{i}_{j}+a b", "other"],
    ["z'", "z^{\\prime}", "prime"],
    ["a", "b", "other"],
  ])("%s → %s is %s", (a, b, expected) => {
    expect(causes(a, b)).toEqual([expected]);
  });
});

describe("rewrittenChars", () => {
  it("leaves out a character an edit only deletes", () => {
    expect(rewrittenChars("2γ", "2")).toEqual([]);
  });
});

describe("outcome", () => {
  it("leaves out an edit that drops a `\\log` base", () => {
    const s = entry(String.raw`\log_2\left(x\right)`);
    expect(
      outcome(s, [
        edit(String.raw`\left(x\right)`),
        edit(String.raw`\log_{2}\left(x\right)`),
      ]).class,
    ).toBe("same_parse");
  });

  it("describes the worst edit, settled or not", () => {
    const s = entry(String.raw`\left(a+b\right)c`);
    expect(
      outcome(s, [edit(null, { settled: false }), edit("a+bc")]),
    ).toMatchObject({ class: "meaning_change", edited: "a+bc" });
    expect(
      outcome(s, [
        edit(String.raw`\left(a+b\right)\cdot c`),
        edit(null, { settled: false }),
      ]),
    ).toEqual({ class: "unsettled" });
  });
});

describe("classify", () => {
  it("leaves edits inside arguments out of `ends`", () => {
    const v = classify(entry("x^2"), {
      latex: "x^2",
      load: { value: "x^2", errors: [] },
      edits: [edit("x^2"), edit("x^{}2", { where: "argument" })],
    });
    expect(v.class).toBe("breaks_on_edit");
    expect(v.ends.class).toBe("identical");
  });
});

describe("dropsLogBase", () => {
  it("is true only when an edit loses a `\\log` base", () => {
    expect(dropsLogBase("\\log_2(x)", "(x)")).toBe(true);
    expect(dropsLogBase("\\log_2(x)", "\\log_{2}(x)")).toBe(false);
  });
});
