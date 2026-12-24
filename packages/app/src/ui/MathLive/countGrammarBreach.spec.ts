import { assert, expect, test, vi } from "vitest";
import { checkGrammar } from "@math3d/math-grammar";
import * as Sentry from "@sentry/react";
import { countGrammarBreach } from "./countGrammarBreach";

/*
 * What is handed to Sentry. That the SDK sends it is in
 * services/sentry.sdk.spec.ts.
 */

vi.mock("@sentry/react", () => ({ metrics: { count: vi.fn() } }));

test("a kept paste has its own counter, and an excerpt with no half of an emoji cut in two", () => {
  countGrammarBreach({
    edit: "paste",
    character: null,
    text: `é${"😀".repeat(300)}`,
    reason: "non-ascii",
    offset: 0,
  });
  expect(Sentry.metrics.count).toHaveBeenLastCalledWith(
    "math_field.pasted_outside_grammar",
    1,
    {
      attributes: {
        edit: "paste",
        character: undefined,
        reason: "non-ascii",
        offset: 0,
        excerpt: `é${"😀".repeat(49)}`,
      },
    },
  );
});

test.each([
  {
    name: "letters and digits, but not the grammar's commands",
    text: String.raw`\frac{x_1}{2k}+\sin\left(t\right)+é`,
    excerpt: String.raw`\frac{a_0}{0a}+\sin\left(a\right)+é`,
  },
  {
    name: "a command the grammar lacks, but not the one it stopped at",
    text: String.raw`C:\Users\sam\notes`,
    excerpt: String.raw`a:\Users\aaa\aaaaa`,
  },
  {
    name: "an environment's content, but not its name",
    text: String.raw`\begin{bmatrix}x\end{bmatrix}`,
    excerpt: String.raw`\begin{bmatrix}a\end{bmatrix}`,
  },
  {
    name: "letters outside ASCII, but not the character it stopped at",
    text: "é+Zoë",
    excerpt: "é+aaa",
  },
])("the excerpt masks $name", ({ text, excerpt }) => {
  const check = checkGrammar(text);
  assert(!check.ok);
  countGrammarBreach({ edit: "paste", character: null, text, ...check });
  expect(Sentry.metrics.count).toHaveBeenLastCalledWith(expect.anything(), 1, {
    attributes: expect.objectContaining({ excerpt }),
  });
});
