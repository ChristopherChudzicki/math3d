import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      {
        // The app's tests, with the app's own plugins and `@/` alias.
        extends: "./vite.config.ts",
        test: {
          name: "jsdom",
          globals: true,
          // RTK's dev checks warn on wall-clock time, so a GC pause or CPU contention
          // fails a test via failOnConsole. Real slowness fails every attempt.
          retry: { count: 2, condition: /InvariantMiddleware took \d+ms/ },
          setupFiles: ["./src/setupTests.ts"],
          environment: "jsdom",
          env: {
            VITE_DISPLAY_AUTH_FLOWS: "true",
            VITE_ENABLE_DUMMY_AUTH: "true",
          },
          // The Worker's tests run in workerd: vitest.worker.config.ts.
          exclude: ["**/playwright/**", "./src/worker/**"],
          include: ["./src/**/*.{test,spec}.{ts,tsx}"],
          css: {
            include: /\*.module.css/,
            modules: {
              classNameStrategy: "non-scoped",
            },
          },
        },
      },
      {
        // Build-time plugin code and the lint config run in Node, not the
        // browser, and need none of the app's plugins.
        test: {
          name: "node",
          globals: true,
          environment: "node",
          include: ["./vite-plugins/**/*.spec.ts", "./eslint.config.spec.ts"],
        },
      },
      "./vitest.worker.config.ts",
    ],
  },
});
