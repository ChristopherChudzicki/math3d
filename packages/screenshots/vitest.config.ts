import { defineProject } from "vitest/config";
import { cloudflareTest } from "@cloudflare/vitest-plugin";

// Runs in workerd via @cloudflare/vitest-plugin so runtime globals
// (HTMLRewriter, R2) exist. r2Buckets gives tests a REAL in-memory R2 binding
// (env.SCREENSHOTS_BUCKET from "cloudflare:workers") to exercise the cache
// get/put semantics for real. Keep compatibilityDate and
// compatibilityFlags in sync with wrangler.jsonc.
export default defineProject({
  plugins: [
    cloudflareTest({
      miniflare: {
        compatibilityDate: "2026-07-04",
        compatibilityFlags: ["nodejs_compat"],
        r2Buckets: ["SCREENSHOTS_BUCKET"],
        // Plain-text vars are `bindings` in miniflare (NOT `vars` — that's the
        // wrangler.jsonc spelling). This surfaces as env.FRAME_ORIGIN via
        // `import { env } from "cloudflare:workers"`.
        bindings: {
          FRAME_ORIGIN: "https://next.math3d.org",
          RENDER_SECRET: "shh", // pragma: allowlist secret — test fixture, not a real secret
          RENDER_DEADLINE_MS: 20000,
        },
      },
    }),
  ],
  test: {
    name: "screenshots",
    include: ["./src/**/*.{test,spec}.ts"],
  },
});
