import { beforeAll, expect, test } from "vitest";
import type { MathfieldElement } from "@math3d/math-live";
import { checkGrammar } from "@math3d/math-grammar";
import mountRealMathfield from "@/test_util/realMathfield";

// What MathLive does alone, which functionNames.ts exists for. If one of these
// fails after a MathLive upgrade, reconsider whether the app needs that module.
// The module itself is tested in the E2E suite (mathfield-grammar.test.ts).

let field: MathfieldElement;

beforeAll(() => {
  field = mountRealMathfield();
});

/** Runs `edit` with the caret at `stop` of a name; whether the grammar takes the result. */
const staysInGrammar = (stop: number, edit: () => void) => {
  field.setValue(String.raw`\operatorname{abs}`);
  field.position = stop;
  edit();
  // The edit did something.
  expect(field.getValue()).not.toBe(String.raw`\operatorname{abs}`);
  return checkGrammar(field.getValue()).ok;
};

test("a letter typed at any caret stop inside a function's name leaves the grammar", () => {
  // 0 is before the name, 4 just inside its end and 5 after it.
  const results = [0, 1, 2, 3, 4, 5].map((stop) =>
    staysInGrammar(stop, () => field.insert("t")),
  );
  expect(results).toEqual([true, false, false, false, false, true]);
});

test("a letter deleted from a function's name leaves a name", () => {
  expect(staysInGrammar(3, () => field.executeCommand("deleteBackward"))).toBe(
    true,
  );
  expect(field.getValue()).toBe(String.raw`\operatorname{\mathrm{as}}`);
});
