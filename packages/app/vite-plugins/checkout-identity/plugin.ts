import { realpathSync } from "node:fs";
import path from "node:path";
import type { Connect, Plugin } from "vite";

/**
 * Identify which checkout this server serves, so the e2e suite can refuse to
 * run against another checkout's server (git worktrees share the backend and
 * can inherit each other's ports; see global.setup.ts in app-tests-e2e).
 * Dev/preview servers only — production is a static build on a CDN, which
 * never runs these hooks.
 */
export const checkoutIdentity = (): Plugin => {
  // realpath'd so symlinked checkout paths compare equal.
  const checkoutRoot = realpathSync(
    path.resolve(import.meta.dirname, "../../../.."),
  );
  const addHeader: Connect.NextHandleFunction = (_req, res, next) => {
    res.setHeader("X-Checkout-Root", checkoutRoot);
    next();
  };
  return {
    name: "math3d:checkout-identity",
    configureServer(server) {
      server.middlewares.use(addHeader);
    },
    configurePreviewServer(server) {
      server.middlewares.use(addHeader);
    },
  };
};
