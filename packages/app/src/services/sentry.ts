import * as Sentry from "@sentry/react";
import type { AnyRouter } from "@tanstack/react-router";
import { APP_VERSION } from "@/config/version";
import type { GrammarBreach } from "@/ui/MathLive";

const dsn = import.meta.env.VITE_SENTRY_DSN;

// Unset DSN ⇒ no-op. Production is the only environment that supplies one.
if (dsn) {
  Sentry.init({
    dsn,
    environment: "production",
    release: APP_VERSION,
    // Keeps Sentry from inferring the user's IP address.
    dataCollection: { userInfo: false },
    // A synthetic stack would make `captureMessage` (an info-level "renderer
    // unsupported", say) count as an errored session.
    attachStacktrace: false,
    tracesSampleRate: 1,
  });
}

/**
 * Traces page loads and navigations, named by route id (`/{-$sceneKey}`).
 * Call before the router's first load, which names the page-load span.
 */
export const traceRouter = (router: AnyRouter) => {
  if (!dsn) return;
  Sentry.addIntegration(Sentry.tanstackRouterBrowserTracingIntegration(router));
};

/**
 * How much of a field's text a metric carries on each side of the failure.
 * Sentry drops a metric over 2 KB, and a pasted text can be far longer.
 */
const EXCERPT_REACH = 100;

/** Counts an edit a math field refused, or a paste it kept outside the grammar. */
export const countGrammarBreach = (breach: GrammarBreach) => {
  const { edit, character, reason, offset, text } = breach;
  const name =
    edit === "paste"
      ? "math_field.pasted_outside_grammar"
      : "math_field.edit_refused";
  const start = Math.max(0, offset - EXCERPT_REACH);
  // A cut through an emoji leaves half of its surrogate pair, for which Sentry
  // may reject every metric sent along with this one.
  const excerpt = text
    .slice(start, offset + EXCERPT_REACH)
    .replace(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/g, "");
  Sentry.metrics.count(name, 1, {
    attributes: {
      edit,
      character: character ?? undefined,
      reason,
      offset,
      excerpt,
    },
  });
};
