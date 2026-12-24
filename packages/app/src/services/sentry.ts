import { GRAMMAR_WORDS } from "@math3d/math-grammar";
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

/**
 * `excerpt` with each letter as "a" and each digit as "0": a paste can be the
 * wrong clipboard, and `C:\Users\sam` would be sent as it is. Kept: the
 * grammar's own commands, the command or character at `failure`, and the names
 * of environments: `\begin{bmatrix}` fails at its `\begin`.
 */
const masked = (excerpt: string, failure: number): string =>
  excerpt.replace(
    /(\\(?:begin|end)\{[a-zA-Z]+\*?\})|\\[a-zA-Z]+|[^]/gu,
    (token, environment: string | undefined, index: number) =>
      environment || index === failure || GRAMMAR_WORDS.has(token.slice(1))
        ? token
        : token.replace(/\p{L}/gu, "a").replace(/\p{N}/gu, "0"),
  );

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
  const excerpt = masked(
    text.slice(start, offset + EXCERPT_REACH),
    offset - start,
  ).replace(/[\uD800-\uDBFF]$/, "");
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
