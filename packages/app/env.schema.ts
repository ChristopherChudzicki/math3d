import { Schema, defineConfig } from "@julr/vite-plugin-validate-env";

/**
 * The app's `import.meta.env` variables. The dev server, the build and the
 * tests all refuse to start when a required one is missing, and
 * src/types/env.d.ts takes the variables' types from here.
 */
export default defineConfig({
  VITE_API_BASE_URL: Schema.string(),
  VITE_LEGACY_APP_BASE_URL: Schema.string(),
  VITE_ISSUE_URL: Schema.string(),
  VITE_CONTACT_EMAIL: Schema.string(),
  VITE_SITE_ORIGIN: Schema.string(),
  VITE_APP_VERSION: Schema.string.optional(),
  VITE_DISPLAY_AUTH_FLOWS: Schema.string.optional(),
  // Offer sign-in through allauth's dummy provider, which mints a session
  // from an unsigned payload. The backend installs that provider only when
  // IS_DEPLOYMENT is false; this keeps the button out of deployed bundles.
  VITE_ENABLE_DUMMY_AUTH: Schema.string.optional(),
  VITE_SENTRY_DSN: Schema.string.optional(),
  VITE_GA_MEASUREMENT_ID: Schema.string.optional(),
  // Serve the app against @math3d/mock-api instead of a real backend.
  VITE_USE_MSW: Schema.string.optional(),
});
