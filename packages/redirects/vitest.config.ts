import { defineProject } from "vitest/config";
import { cloudflareTest } from "@cloudflare/vitest-plugin";

export default defineProject({
  plugins: [
    // Keep compatibilityDate in sync with wrangler.jsonc.
    cloudflareTest({ miniflare: { compatibilityDate: "2026-07-04" } }),
  ],
  test: {
    name: "redirects",
    include: ["./src/**/*.{test,spec}.ts"],
  },
});
