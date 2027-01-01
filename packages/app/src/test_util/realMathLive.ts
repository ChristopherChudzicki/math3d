import { createRequire } from "node:module";
import path from "node:path";

const nodeRequire = createRequire(__filename);

/**
 * MathLive's browser build, by file path: from 0.112 its `exports` block Node,
 * so `require.resolve("@math3d/mathlive")` throws. `fonts.css` is still
 * exported, and sits beside it.
 */
const realMathLivePath = (): string =>
  path.join(
    path.dirname(nodeRequire.resolve("@math3d/mathlive/fonts.css")),
    "mathlive.min.js",
  );

/** The real MathLive, which setupTests.ts mocks. Needs a DOM. */
const loadRealMathLive = (): typeof import("@math3d/mathlive") =>
  nodeRequire(realMathLivePath()) as typeof import("@math3d/mathlive");

export { loadRealMathLive, realMathLivePath };
