import { defineConfig } from "vitest/config";

export default defineConfig({
  // For mathlive.spec.ts, as in the math-grammar package: MathLive's `node`
  // entry cannot make a field.
  resolve: { conditions: ["browser", "development"] },
  test: { server: { deps: { inline: ["mathlive"] } } },
});
