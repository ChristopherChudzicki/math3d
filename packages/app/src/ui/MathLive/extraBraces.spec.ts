import { expect, test } from "vitest";
import { checkGrammar } from "@math3d/math-grammar";
import { replaceExtraBraces } from "./extraBraces";

const R = String.raw;

test.each([
  // Dropped, the braces would leave `\sin t+1`, which is sin(t)+1, and `2e+1`,
  // which is an error.
  {
    name: "braces that hold no argument, as parentheses",
    latex: R`{t+1}^2+\sin{t+1}+1/{t+1}+2{e}+1`,
    expected: R`\left(t+1\right)^2+\sin\left(t+1\right)+1/\left(t+1\right)+2\left(e\right)+1`,
  },
  {
    name: "extra braces inside arguments, and not the arguments",
    latex: R`\frac{{t}}{2}+\sqrt{1/{t+1}}^{2}`,
    expected: R`\frac{t}{2}+\sqrt{1/\left(t+1\right)}^{2}`,
  },
  {
    name: "parentheses in braces, as SymPy writes a call",
    latex: R`\operatorname{atan2}{\left(t,\sin{\left(u\right)}\right)}`,
    expected: R`\operatorname{atan2}\left(t,\sin\left(u\right)\right)`,
  },
  {
    name: "two pairs of parentheses in braces",
    latex: R`\sin{\left(t\right)\left(u\right)}`,
    expected: R`\sin\left(\left(t\right)\left(u\right)\right)`,
  },
  // `\operatorname{norm}\left[3,4\right]` is an error.
  {
    name: "a vector in braces",
    latex: R`\operatorname{norm}{\left[3,4\right]}`,
    expected: R`\operatorname{norm}\left(\left[3,4\right]\right)`,
  },
  {
    name: "braces around a definition",
    latex: R`{f\left(t\right)=t+1}`,
    expected: R`f\left(t\right)=t+1`,
  },
  {
    name: "braces straight after a row break",
    latex: R`\begin{cases}1&t<0\\{2}&t>0\end{cases}`,
    expected: R`\begin{cases}1&t<0\\\left(2\right)&t>0\end{cases}`,
  },
])("replaces $name", ({ latex, expected }) => {
  expect(replaceExtraBraces(latex)).toBe(expected);
  expect(checkGrammar(expected)).toEqual({ ok: true });
});

test.each([
  // In parentheses, MathLive would drop the `\over`: 1+(t+12).
  { name: "a fraction written with \\over", latex: R`1+{t+1\over2}` },
  { name: "a brace with no partner", latex: "1+{t" },
  // A limit, not a goal: a long text takes too long to rewrite.
  { name: "more than 25 pairs", latex: "{t}".repeat(26) },
])("keeps $name", ({ latex }) => {
  expect(replaceExtraBraces(latex)).toBe(latex);
});
