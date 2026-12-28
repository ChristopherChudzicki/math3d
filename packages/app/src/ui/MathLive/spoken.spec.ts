import { createRequire } from "node:module";
import { expect, test, vi } from "vitest";
import { spoken } from "./spoken";

// The real MathLive, which setupTests.ts mocks.
vi.mock("mathlive", () => createRequire(__filename)("mathlive"));

test.each([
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
