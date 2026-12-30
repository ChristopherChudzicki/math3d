import sharedConfig from "@math3d/eslint-config";
import { defineConfig } from "eslint/config";

export default defineConfig(sharedConfig, {
  rules: {
    // Filling the caller's buffers and materials is this package's job.
    "no-param-reassign": ["error", { props: false }],
  },
});
