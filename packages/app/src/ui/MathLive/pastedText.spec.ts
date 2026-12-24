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
    name: "a subscript and a root's argument in parentheses, which it braces",
    latex: R`\sqrt(t_(k+1))`,
    expected: R`\sqrt{\left(t_{\left(k+1\right)}\right)}`,
  },
  {
    name: "a star before a letter, which needs a space",
    latex: R`3*k`,
    expected: R`3\cdot k`,
  },
  {
    name: "mathjs's elementwise product",
    latex: R`u.*v`,
    expected: R`u\cdot v`,
  },
  {
    name: "a times sign",
    latex: "3×k",
    expected: R`3\cdot k`,
  },
  {
    name: "every character MathLive writes as a superscript, or as a subscript",
    latex: "u⁰ⁱ¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼ⁿ+v₀₁₂₃₄₅₆₇₈₉₊₋₌ₐₑₒₓ",
    expected: R`u^{0i123456789+-=n}+v_{0123456789+-=aeox}`,
  },
])("rewrites $name", ({ latex, expected }) => {
  expect(toGrammarSpelling(latex)).toBe(expected);
  expect(checkGrammar(expected)).toEqual({ ok: true });
  expect(toGrammarSpelling(expected)).toBe(expected);
});

test.each([
  { name: "a starred environment", latex: R`\begin{align*}2x\end{align*}` },
  { name: "a star Markdown escapes", latex: R`a\*b` },
  { name: "escaped parentheses, which mark math", latex: R`\(x+1\)` },
  { name: "a parenthesis with no partner", latex: R`(q` },
])("keeps $name", ({ latex }) => {
  expect(toGrammarSpelling(latex)).toBe(latex);
});
