import { expect, test, vi } from "vitest";
import { spoken } from "./spoken";

vi.mock("@math3d/math-live", async () =>
  (await import("@/test_util/realMathLive")).loadRealMathLive(),
);

test.each([
  [
    String.raw`f\left(x\right)+g_1\left(t\right)`,
    "'F' Open paren. 'X' Close paren. plus 'G' sub 1 Open paren. 'T' Close paren.",
  ],
  [
    String.raw`\left|\vec{v}\right|\sin\left(t\right)`,
    "Vertical bar vector 'V' Vertical bar sine Open paren. 'T' Close paren.",
  ],
  [String.raw`\left\lbrace x\right\rbrace`, "open brace 'X' close brace"],
  [String.raw`t\ne1`, "'T' is not equal to 1"],
  [String.raw`t\neq u`, "'T' is not equal to 'U'"],
  // The second row's value is a product of `n` and `e`, not `\ne`.
  [
    String.raw`\begin{cases}1&t\ne1\\ne&\text{otherwise}\end{cases}`,
    "begin cases row 1 column 1: 1, column 2: 'T' is not equal to 1, row 2 column 1: 'N' 'E', column 2: otherwise end cases",
  ],
  // Half-typed: the second row's value starts with `\ne`.
  [
    String.raw`\begin{cases}1&t\\\ne1&\text{otherwise}\end{cases}`,
    "begin cases row 1 column 1: 1, column 2: 'T', row 2 column 1: is not equal to 1, column 2: otherwise end cases",
  ],
])("%s is spoken as “%s”", (latex, words) => {
  expect(spoken(latex)).toBe(words);
});

test("LaTeX that MathLive refuses is spoken as it is written", () => {
  // MathLive logs what it refuses: here, a link with a bad URL.
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect(spoken(String.raw`\href{foo}{x}`)).toBe(String.raw`\href{foo}{x}`);
});
