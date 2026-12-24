import { GRAMMAR_WORDS } from "@math3d/math-grammar";
import * as Sentry from "@sentry/react";
import type { GrammarBreach } from "./grammarVeto";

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
const countGrammarBreach = (breach: GrammarBreach) => {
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

export { countGrammarBreach };
