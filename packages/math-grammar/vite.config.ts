import { defineConfig } from "vitest/config";

export default defineConfig({
  // MathLive's `node` entry cannot make a field; its browser one runs in jsdom.
  resolve: { conditions: ["browser", "development"] },
  test: { server: { deps: { inline: ["mathlive"] } } },
});
