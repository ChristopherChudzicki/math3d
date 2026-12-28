import { sentryVitePlugin } from "@sentry/vite-plugin";
import type { PluginOption } from "vite";

/**
 * Uploads source maps to Sentry on release builds, which are the ones given
 * SENTRY_ORG_TOKEN. e2e.yml and the rc dry run build without one.
 */
export const sentry = (env: NodeJS.ProcessEnv): PluginOption => {
  const authToken = env.SENTRY_ORG_TOKEN;
  if (!authToken) return null;
  // A token means this is a release build, so an incomplete upload config is a
  // bug: `errorHandler` below would otherwise reduce it to a warning.
  const release = env.VITE_APP_VERSION;
  const project = env.SENTRY_PROJECT;
  if (!release || !project) {
    const missing = [
      !release && "VITE_APP_VERSION",
      !project && "SENTRY_PROJECT",
    ].filter(Boolean);
    throw new Error(
      `SENTRY_ORG_TOKEN is set but source-map upload is misconfigured (missing: ${missing.join(", ")}); Sentry would show minified stack traces for this release.`,
    );
  }
  // An org token carries its own org, which is why no SENTRY_ORG is needed; the
  // plugin skips the org requirement on exactly this prefix.
  if (!authToken.startsWith("sntrys_")) {
    throw new Error(
      "SENTRY_ORG_TOKEN must be a Sentry organization auth token (prefix `sntrys_`); other token types also need an org slug, which this build does not supply.",
    );
  }
  return sentryVitePlugin({
    project,
    authToken,
    release: { name: release },
    // The plugin throws by default; a Sentry outage must not fail a release.
    errorHandler: (err) => {
      // eslint-disable-next-line no-console
      console.warn("Sentry source map upload failed:", err);
    },
  });
};
