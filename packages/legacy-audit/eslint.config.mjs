import sharedConfig from "@math3d/eslint-config";
import { defineConfig } from "eslint/config";

export default defineConfig(
  sharedConfig,
  {
    // The audit reads its own JSON files and evaluated math of any shape. Only
    // its reports depend on them, not the app.
    files: ["**/*.ts", "**/*.tsx"],
    rules: {
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-return": "off",
    },
  },
  {
    // CLIs that Node runs directly (type stripping), which needs `.ts`
    // import paths, and the modules they import.
    files: ["src/pass3/**", "src/pass4/roundtrip.ts", "src/pass4/io.ts"],
    rules: {
      "import/extensions": ["error", "ignorePackages", { ts: "always" }],
      "no-console": "off",
    },
  },
  {
    // Pass 4's browser page, which Vite builds against the app's own
    // sources and dependencies (src/pass4/roundtrip.ts).
    files: ["src/pass4/page/**"],
    rules: {
      "import/no-extraneous-dependencies": "off",
    },
  },
);
