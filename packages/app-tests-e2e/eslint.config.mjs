import sharedConfig from "@math3d/eslint-config";
import { defineConfig } from "eslint/config";

export default defineConfig(
  sharedConfig,
  {
    rules: {
      // Playwright's fixture callback is also called `use`.
      "react-hooks/rules-of-hooks": "off",
      // Nothing depends on this package: it is private, and every file is
      // Playwright spec code, a helper for it, or a dev script. The shared
      // allowlist keys on `*.spec.ts`; these specs are `*.test.ts`, so a glob
      // set here would just re-spell the package.
      "import/no-extraneous-dependencies": ["error", { devDependencies: true }],
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@playwright/test",
              importNames: ["test"],
              message:
                "Import `test` from @/fixtures/users, which fails a test on any Content-Security-Policy violation.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/fixtures/users.ts", "src/global.setup.ts", "src/**/*.unit.ts"],
    rules: { "no-restricted-imports": "off" },
  },
);
