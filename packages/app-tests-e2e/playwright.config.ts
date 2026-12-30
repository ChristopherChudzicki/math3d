import { defineConfig, devices } from "@playwright/test";
import env from "./src/env";
import { CHROMIUM_3D } from "./src/projects";

/**
 * The math-field files. Key events, paste, text insertion and focus styling
 * differ between browsers, so a math-field bug can exist in one browser only.
 */
const MATH_FIELD_TESTS = [
  "**/mathfield*.test.ts",
  "**/piecewise.test.ts",
  "**/item-width.test.ts",
  "**/virtual-keyboard-in-popover.test.ts",
];

/** In CI the longest math-field test has run past the default 30s in WebKit. */
const MATH_FIELD_TIMEOUT = 60_000;

/**
 * The files that draw the 3D scene. It is on for every test here and off for
 * every other test (the `page` fixture in `src/fixtures/users.ts`).
 */
const TESTS_3D = ["**/src/tests/viewport/**/*.test.ts", "**/src/og/*.test.ts"];

export default defineConfig({
  testDir: "src/",
  testMatch: "**/?(*.)+(test).ts",
  forbidOnly: !!process.env.CI,
  workers: process.env.CI ? 2 : "50%",
  reporter: "html",
  use: {
    baseURL: env.TEST_APP_URL,
    trace: process.env.CI ? "retain-on-failure" : "off",
  },
  // Start the frontend if nothing is serving TEST_APP_URL yet. Locally an
  // already-running dev server is reused (or one is started); in CI the
  // production build from the preceding `yarn build` step is served via
  // `vite preview`.
  webServer: {
    command: process.env.CI ? "yarn preview" : "yarn start",
    url: env.TEST_APP_URL,
    reuseExistingServer: !process.env.CI,
    cwd: env.PROJECT_CWD,
    timeout: 120_000,
  },
  projects: [
    {
      name: "setup",
      testMatch: /global.setup\.ts/,
    },
    {
      // Pure-Node unit tests for the test utilities themselves: no browser and
      // no `setup` dependency. Named *.unit.ts so the default `test.ts`
      // testMatch (inherited by chromium) skips them and only this project runs
      // them.
      name: "unit",
      testMatch: /\.unit\.ts$/,
    },
    {
      name: "chromium",
      testIgnore: TESTS_3D,
      use: { ...devices["Desktop Chrome"] },
      dependencies: ["setup"],
    },
    {
      name: CHROMIUM_3D,
      testMatch: TESTS_3D,
      // Headless Chromium renders in software: on a busy machine a scene can
      // take over 15s to draw, and longer the more of them draw at once.
      workers: 2,
      timeout: 60_000,
      expect: { timeout: 45_000 },
      use: { ...devices["Desktop Chrome"] },
      dependencies: ["setup"],
    },
    {
      name: "firefox",
      testMatch: MATH_FIELD_TESTS,
      timeout: MATH_FIELD_TIMEOUT,
      use: { ...devices["Desktop Firefox"] },
      dependencies: ["setup"],
    },
    {
      name: "webkit",
      testMatch: MATH_FIELD_TESTS,
      timeout: MATH_FIELD_TIMEOUT,
      use: { ...devices["Desktop Safari"] },
      dependencies: ["setup"],
    },
  ],
});
