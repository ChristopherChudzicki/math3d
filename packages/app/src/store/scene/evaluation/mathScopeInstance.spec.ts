import { describe, test, expect } from "vitest";
import { UnmetDependencyError } from "@math3d/mathscope";
import { displayName } from "@math3d/parser";
import { itemEntries } from "@/test_util/mathItems";
import { makeMathScope, builtins } from "./mathScopeInstance";

describe("makeMathScope", () => {
  test("sin and cos are builtin", () => {
    const mathScope = makeMathScope();
    mathScope.setExpressions([
      { id: "a", parseable: String.raw`\sin\left(\pi/6\right)` },
      { id: "b", parseable: String.raw`\cos\left(\pi/3\right)` },
    ]);
    expect(mathScope.results.get("a")).toBeCloseTo(0.5);
    expect(mathScope.results.get("b")).toBeCloseTo(0.5);
  });

  test("a function can index with end", () => {
    const mathScope = makeMathScope();
    mathScope.setExpressions([
      {
        id: "a",
        parseable: {
          type: "assignment",
          lhs: "a",
          rhs: "\\left[10,20,30\\right]",
        },
      },
      {
        id: "f",
        parseable: {
          type: "assignment",
          lhs: String.raw`f\left(t\right)`,
          rhs: "a\\left[\\operatorname{end}\\right]+t",
        },
      },
      { id: "b", parseable: String.raw`f\left(1\right)` },
    ]);
    expect(itemEntries(mathScope.errors)).toEqual(new Map());
    expect(mathScope.results.get("b")).toBe(31);
  });

  const itemFunction = (rhs: string) => ({
    type: "function" as const,
    params: ["x", "y"],
    rhs,
  });

  test("no expression can read an item function", () => {
    const mathScope = makeMathScope();
    mathScope.setExpressions([
      { id: "s1", parseable: itemFunction("x+y") },
      { id: "s2", parseable: itemFunction("x-y") },
      { id: "p", parseable: String.raw`_f\left(1,1\right)` },
    ]);
    expect(itemEntries(mathScope.errors)).toEqual(
      new Map([["p", new UnmetDependencyError(["_f"], displayName)]]),
    );
  });

  test("an item function can call a user's function named _f", () => {
    const mathScope = makeMathScope();
    mathScope.setExpressions([
      {
        id: "u",
        parseable: {
          type: "assignment",
          lhs: String.raw`_f\left(t\right)`,
          rhs: "t^2",
        },
      },
      { id: "s", parseable: itemFunction(String.raw`x+_f\left(y\right)`) },
    ]);
    const f = mathScope.results.get("s") as (x: number, y: number) => number;
    expect(f(1, 3)).toBe(10);
  });

  test("without axis items, the axis helpers are undefined", () => {
    const mathScope = makeMathScope();
    mathScope.setExpressions([
      {
        id: "a",
        parseable: {
          type: "assignment",
          lhs: "a",
          rhs: String.raw`\operatorname{rescale}_x\left(0\right)`,
        },
      },
    ]);
    expect(mathScope.results.has("a")).toBe(false);
    expect(mathScope.errors.has("a")).toBe(true);
  });

  test("builtin list has: sin, cos, exp, log...", () => {
    /**
     * Builtins list is via a mathjs property that isn't really documented, so
     * let's just sanity check that it is generating correctly.
     */
    expect(builtins).toContain("sin");
    expect(builtins).toContain("cos");
    expect(builtins).toContain("exp");
    expect(builtins).toContain("log");
  });
});
