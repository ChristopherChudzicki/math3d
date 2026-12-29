import "./mathlive";

import { MathfieldElement } from "mathlive";
import { LATEX_SPAN } from "@math3d/parser";

const CASES = /(\\(?:begin|end))\{[dr]?cases\}/g;

/** `\ne`, or a row break: `\\ne` starts a row of `cases` with `n` and `e`. */
const ROW_BREAK_OR_NOT_EQUAL = /(\\\\)|\\neq?(?![a-zA-Z])/g;

/**
 * MathLive's words for `latex`, read from the label it gives a `<math-span>`:
 * 0.112 exports no function for them. `latex` itself if MathLive refuses it,
 * as it does a link with a bad URL.
 */
const speak = (latex: string): string => {
  // A new span each time: MathLive (0.111) keeps a span's first label when its
  // text changes.
  const span = document.createElement("math-span");
  span.textContent = latex;
  span.render();
  return span.getAttribute("aria-label") ?? latex;
};

/**
 * `speak(latex)` as when no speech markup is named (`mathlive.ts` names one).
 * With one named, letters aren't quoted and some words run together: "fOpen
 * paren. x Close paren." for `f\left(x\right)`.
 */
const withoutMarkup = (latex: string): string => {
  const markup = MathfieldElement.textToSpeechMarkup;
  MathfieldElement.textToSpeechMarkup = "";
  try {
    return speak(latex);
  } finally {
    MathfieldElement.textToSpeechMarkup = markup;
  }
};

/**
 * MathLive's spoken form of `latex`, as plain text. MathLive (0.111 and
 * 0.112.1) says nothing for `\ne`, so its words go in as text. Nor for
 * `cases`, so they are read as a matrix, which the stored-math grammar doesn't
 * have, and named "cases" again. If MathLive comes to speak either, its
 * rewrite here can go.
 */
const spoken = (latex: string): string =>
  withoutMarkup(
    latex
      .replace(
        ROW_BREAK_OR_NOT_EQUAL,
        (_, rowBreak) => rowBreak ?? String.raw`\text{ is not equal to }`,
      )
      .replace(CASES, "$1{matrix}"),
  )
    // The tags for speech synthesizers that MathLive leaves in its text.
    .replace(/<[^>]*>/g, " ")
    .replace(/\b(begin|end) matrix\b/g, "$1 cases")
    .replace(/\s+/g, " ")
    .trim();

/**
 * `text`, such as an error's message, with each `\(…\)` span (see `latexSpan` in
 * `@math3d/parser`) in its spoken form. `MathText` is the typeset counterpart.
 */
const spokenText = (text: string): string =>
  text
    .split(LATEX_SPAN)
    .map((piece, i) => (i % 2 === 0 ? piece : spoken(piece)))
    .join("");

export { spoken, spokenText };
