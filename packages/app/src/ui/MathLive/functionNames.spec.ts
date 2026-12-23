import { expect, test } from "vitest";
import { rejoinFunctionNames } from "./functionNames";

// Which keys write which pieces is tested with real keys, in the E2E suite
// (mathfield-grammar.test.ts).
test.each([
  {
    name: "pieces, each in its own \\mathrm",
    latex: String.raw`\operatorname{\mathrm{fl}\mathrm{o}\mathrm{or}}\left(x\right)`,
    expected: String.raw`\operatorname{floor}\left(x\right)`,
  },
  {
    name: "bare letters and digits beside a \\mathrm",
    latex: String.raw`\operatorname{g\mathrm{rid}2}`,
    expected: String.raw`\operatorname{grid2}`,
  },
  {
    name: "each name of several",
    latex: String.raw`\operatorname{\mathrm{na}me}+\operatorname{o\mathrm{ther}}`,
    expected: String.raw`\operatorname{name}+\operatorname{other}`,
  },
])("rejoins $name", ({ latex, expected }) => {
  expect(rejoinFunctionNames(latex)).toBe(expected);
});

test.each([
  { name: "one bare word", latex: String.raw`\operatorname{floor}` },
  // What MathLive writes for a name typed as a shortcut.
  { name: "one \\mathrm", latex: String.raw`\operatorname{\mathrm{floor}}` },
  {
    name: "pieces that would start with a digit",
    latex: String.raw`\operatorname{2\mathrm{floor}}`,
  },
  {
    name: "pieces around something else",
    latex: String.raw`\operatorname{\mathrm{fl}+\mathrm{oor}}`,
  },
])("leaves $name as it is", ({ latex }) => {
  expect(rejoinFunctionNames(latex)).toBe(latex);
});
