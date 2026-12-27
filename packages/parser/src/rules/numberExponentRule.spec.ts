import { expect, test } from "vitest";
import { latexParser as parser } from "../parsers";

const evaluate = (latex: string) =>
  parser.parse(latex).evaluate(new Map([["x2e", 5]]));

test.each(["2e+1", String.raw`\pi+2e+1-\pi`])(
  "%s errors, and says what to type",
  (latex) => {
    expect(() => parser.parse(latex)).toThrow(
      `"2e+1" could be a number or a sum. For 20, type 2e1. To multiply by e, type 2*e+1.`,
    );
  },
);

test.each([
  // What the message says to type.
  { latex: "2e1", value: 20 },
  { latex: String.raw`2\cdot e+1`, value: 2 * Math.E + 1 },
  // A limit, not a goal: stored scenes hold numbers written so.
  { latex: "2e+10", value: 2e10 },
  { latex: "2e-1", value: 0.2 },
  { latex: "x2e+1", value: 6 },
  // The parser reads one digit after a "^", so this is 1^2·e+1.
  { latex: "1^2e+1", value: Math.E + 1 },
])("$latex is $value", ({ latex, value }) => {
  expect(evaluate(latex)).toBeCloseTo(value);
});
