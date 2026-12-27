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
    name: "square brackets, and a pair and a call inside them",
    latex: R`[[1,g(t)],[3,4]]`,
    expected: R`\left[\left[1,g\left(t\right)\right],\left[3,4\right]\right]`,
  },
  {
    name: "a fence with a space before each bracket",
    latex: R`\left (3-t\right )+\left [1,2\right ]`,
    expected: R`\left(3-t\right)+\left[1,2\right]`,
  },
  {
    name: "a parenthesis straight after a row break",
    latex: R`\begin{cases}1&t>2\\(t+1)^2&t<0\end{cases}`,
    expected: R`\begin{cases}1&t>2\\\left(t+1\right)^2&t<0\end{cases}`,
  },
  {
    name: "an exponent in parentheses, which it braces",
    latex: R`2^ (n+1)k`,
    expected: R`2^{\left(n+1\right)}k`,
  },
  {
    name: "a subscript and a root's argument in parentheses, which it braces",
    latex: R`\sqrt(t_(k+1))`,
    expected: R`\sqrt{\left(t_{\left(k+1\right)}\right)}`,
  },
  {
    name: "sized brackets, which lose their size, one after a row break",
    latex: R`\begin{cases}\big(t+1\big)^2&t>2\\\Biggl[1,2\Biggr]&t<0\end{cases}`,
    expected: R`\begin{cases}\left(t+1\right)^2&t>2\\\left[1,2\right]&t<0\end{cases}`,
  },
  {
    name: "a star before a letter, which needs a space",
    latex: R`3*k`,
    expected: R`3\cdot k`,
  },
  {
    name: "a space between two names, one after a row break",
    latex: R`\begin{cases}1&t>2\\k t2 u&t<0\end{cases}`,
    expected: R`\begin{cases}1&t>2\\k\cdot t2\cdot u&t<0\end{cases}`,
  },
  // `2e+3` would be a number.
  {
    name: "a space between a number and e",
    latex: R`2 e+3`,
    expected: R`2\cdot e+3`,
  },
  {
    name: "a space before a division",
    latex: R`k t+k u/2`,
    expected: R`k\cdot t+k\cdot u/2`,
  },
  {
    name: "a row that starts with spacing, and one that starts with a vector",
    latex: R`\begin{cases}1&t>2\\[4pt]2&t>1\\[1,2]&t<0\end{cases}`,
    expected: R`\begin{cases}1&t>2\\2&t>1\\\left[1,2\right]&t<0\end{cases}`,
  },
  {
    name: "a space beside functions with brackets",
    latex: R`k t\sin^{2}(u)+k t\cos(u)`,
    expected: R`k\cdot t\sin^{2}\left(u\right)+k\cdot t\cos\left(u\right)`,
  },
  {
    name: "mathjs's elementwise product",
    latex: R`u.*v`,
    expected: R`u\cdot v`,
  },
  {
    name: "every character MathLive writes as a superscript, or as a subscript",
    latex: "u⁰ⁱ¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼ⁿ+v₀₁₂₃₄₅₆₇₈₉₊₋₌ₐₑₒₓ",
    expected: R`u^{0i123456789+-=n}+v_{0123456789+-=aeox}`,
  },
])("rewrites $name", ({ latex, expected }) => {
  expect(toGrammarSpelling(latex)).toBe(expected);
  expect(checkGrammar(expected)).toEqual({ ok: true });
});

// The grammar has no such root, but the parentheses are right once it is gone.
test("fences parentheses around a root's index", () => {
  const expected = R`\left(\sqrt [3]{t}\right)`;
  expect(toGrammarSpelling(R`(\sqrt [3]{t})`)).toBe(expected);
  // Pasted again from elsewhere, it is rewritten again, and stays as it is.
  expect(toGrammarSpelling(expected)).toBe(expected);
});

test.each([
  { name: "a starred environment", latex: R`\begin{align*}2x\end{align*}` },
  { name: "a star Markdown escapes", latex: R`a\*b` },
  { name: "escaped parentheses, which mark math", latex: R`\(x+1\)` },
  { name: "a times sign, which may mean a cross product", latex: "u×v" },
  { name: "half-open intervals", latex: R`(0,1]+[1,2)+(2,3]` },
  {
    name: "a space in a subscript, in text or after a command",
    latex: R`t_{a b}\text{if so}\pi u`,
  },
  // With a `\cdot`, each would be an expression of another value.
  { name: "a space in text that divides", latex: "k/t u" },
  { name: "a space in text that divides with ÷", latex: "k÷t u" },
  { name: "a space after a function with no brackets", latex: R`\sin k t` },
  {
    name: "a space after an operator with no brackets",
    latex: R`\operatorname{abs} k t`,
  },
  { name: "the space in a fraction with no braces", latex: R`\frac k t` },
  // Without its size, the "[0,1" would be read as the row's spacing.
  {
    name: "sizes on brackets it doesn't fence",
    latex: R`a\\\bigl[0,1\bigr)`,
  },
  { name: "a parenthesis with no partner", latex: R`(q` },
  { name: "a pair that ends inside a script", latex: R`0.5(x^{a)}` },
  { name: "a pair across two groups", latex: R`\frac{[1}{2]}` },
  { name: "the characters it uses as stand-ins", latex: "\uE001x\uE002" },
])("keeps $name", ({ latex }) => {
  expect(toGrammarSpelling(latex)).toBe(latex);
});
