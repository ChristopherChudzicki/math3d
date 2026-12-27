import path from "node:path";
import { defineConfig } from "vite";
import { visualizer } from "rollup-plugin-visualizer";
import react from "@vitejs/plugin-react";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import { ValidateEnv } from "@julr/vite-plugin-validate-env";
import envSchema from "./env.schema.ts";
import { checkoutIdentity } from "./vite-plugins/checkout-identity/plugin.ts";
import { csp } from "./vite-plugins/csp/plugin.ts";
import { compileHelpDoc } from "./vite-plugins/help-docs/compileHelpDoc.ts";
import { markdown } from "./vite-plugins/markdown/plugin.ts";
import { sentry } from "./vite-plugins/sentry/plugin.ts";

// Derive server host/port from APP_BASE_URL so local dev and CI can share
// the same config without hardcoding math3d.localhost. `yarn start` loads it
// from .env.development / .env; CI sets it in the job environment.
const appUrl = new URL(process.env.APP_BASE_URL ?? "http://localhost:3000");
const port = Number(appUrl.port) || 3000;

export default defineConfig({
  server: {
    port,
    // The exact port is load-bearing: backend CORS/CSRF trust and Playwright's
    // server-reuse probe both key on it. Fail loudly rather than silently
    // serving on port+1.
    strictPort: true,
    host: appUrl.hostname,
    allowedHosts: [appUrl.hostname],
  },
  // `vite preview` inherits host/allowedHosts from `server` but not port.
  preview: { port, strictPort: true },
  plugins: [
    ValidateEnv(envSchema),
    // Options live in tsr.config.json, shared with `yarn workspace app generate-routes`.
    // Must precede react().
    tanstackRouter(),
    react(),
    markdown({
      query: "help-doc",
      compile: compileHelpDoc({
        docsRoot: path.resolve(
          import.meta.dirname,
          "./src/app/pages/HelpPage/docs",
        ),
      }),
    }),
    checkoutIdentity(),
    csp(),
    sentry(process.env),
    // `ANALYZE=true yarn build` opens a chart of what is in the bundle.
    process.env.ANALYZE === "true" &&
      visualizer({
        filename: "dist/stats.html",
        template: "sunburst",
        open: true,
        gzipSize: true,
      }),
  ],
  build: {
    // Uploaded to Sentry AND shipped to the CDN — math3d is open source.
    sourcemap: true,
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
});
