import { expect, test } from "vitest";
import { checkGrammar } from "@math3d/math-grammar";
import { toGrammarSpelling } from "./pastedText";

const R = String.raw;

// A real paste into the app's field is tested in the E2E suite
// (mathfield-grammar.test.ts).
test.each([
  {
    name: "a pair of parentheses, and a pair inside it",
    latex: R`g(2(u+1))`,
    expected: R`g\left(2\left(u+1\right)\right)`,
  },
  {
    name: "a pair inside a fence",
    latex: R`\left[(u),v\right]`,
    expected: R`\left[\left(u\right),v\right]`,
  },
  {
    name: "an exponent in parentheses, which it braces",
    latex: R`2^(n+1)k`,
    expected: R`2^{\left(n+1\right)}k`,
  },
  {
    name: "a star before a letter, which needs a space, and before a digit",
    latex: R`3*k*2`,
    expected: R`3\cdot k\cdot2`,
  },
  {
    name: "mathjs's elementwise product",
    latex: R`u.*v`,
    expected: R`u\cdot v`,
  },
  {
    name: "spaces beside operators, brackets and commas, and at the ends",
    latex: R` p + q= \left( r , s \right) `,
    expected: R`p+q=\left(r,s\right)`,
  },
  {
    name: "spaces after a command, but for one before a letter",
    latex: R`\beta  k+\beta +1`,
    expected: R`\beta k+\beta+1`,
  },
  {
    // The space before `.*` is beside a command only once it is `\cdot`.
    name: "a star, then spaces, then parentheses",
    latex: R`2 .*(m)`,
    expected: R`2\cdot\left(m\right)`,
  },
])("rewrites $name", ({ latex, expected }) => {
  expect(toGrammarSpelling(latex)).toBe(expected);
  expect(checkGrammar(expected)).toEqual({ ok: true });
  expect(toGrammarSpelling(expected)).toBe(expected);
});

test.each([
  // Joined, each would read differently.
  { name: "a space inside a number's exponent", latex: R`2e - 3` },
  { name: "a space between ! and =", latex: R`n! =2` },
  { name: "a space between two names", latex: R`m n` },
  { name: "a space after a script's _ or ^", latex: R`y_ \pi^ k` },
  {
    name: "the spaces MathLive writes in a cases",
    latex: R`\begin{cases}u & v>0\\ -u & \text{otherwise}\end{cases}`,
  },
  { name: "text", latex: R`\text{g(t) * 2}` },
  { name: "a parenthesis with no partner", latex: R`(q` },
  // The ] closes the (, so the ) after it has no partner.
  { name: "a parenthesis closed by another bracket", latex: R`(a,b]+c)` },
  // A \left and its \right must share a group and a cell.
  { name: "a pair split across braces", latex: R`\frac{(a}{b)}` },
  { name: "a pair split across cells", latex: R`(a&b)` },
  { name: "a pair in text whose braces don't balance", latex: R`{(a)` },
])("keeps $name", ({ latex }) => {
  expect(toGrammarSpelling(latex)).toBe(latex);
});
