import sharedConfig from "@math3d/eslint-config";
import { defineConfig } from "eslint/config";

export default defineConfig(sharedConfig, {
  rules: {
    // Node runs the sources directly (type stripping), which needs `.ts`
    // import paths.
    "import/extensions": ["error", "ignorePackages", { ts: "always" }],
  },
});
