import { test, expect } from "vitest";
import plainDecimal from "./plainDecimal";

test.each([
  { x: 2.5e-7, expected: "0.00000025" },
  { x: -1.5e22, expected: "-15000000000000000000000" },
  { x: 0.1 + 0.2, expected: "0.30000000000000004" },
])("plainDecimal($x) is $expected", ({ x, expected }) => {
  expect(plainDecimal(x)).toBe(expected);
});
