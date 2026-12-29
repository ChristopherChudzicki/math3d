import { expect, test } from "vitest";
import { SECOND_RENDERER, registerSecondRenderer } from "@/test_util";
import { resolveRenderer } from "./resolveRenderer";

test.each([
  { param: SECOND_RENDERER, preference: "threejs", expected: SECOND_RENDERER },
  { param: "usegpu", preference: SECOND_RENDERER, expected: SECOND_RENDERER },
  { param: null, preference: null, expected: "threejs" },
] as const)(
  "?renderer=$param, preference $preference → $expected",
  ({ expected, ...input }) => {
    registerSecondRenderer();
    expect(resolveRenderer(input)).toBe(expected);
  },
);
