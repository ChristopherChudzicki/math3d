import "./mathlive";

import { convertLatexToSpeakableText } from "mathlive";
import { LATEX_SPAN } from "@math3d/parser";

/**
 * The tags for speech synthesizers that MathLive leaves in its text. Not any
 * tag: `\text{a<b}` has a `<` of its own.
 */
const SPEECH_TAGS = /<\/?(?:break|emphasis|mark|say-as)\b[^<>]*>/g;

const CASES = /(\\(?:begin|end))\{[dr]?cases\}/g;

/**
 * `\ne`, unless its backslash ends a row break: `\\ne` starts a row of `cases`
 * with the names `n` and `e`, and `\\\ne` starts one with `≠`.
 */
const NOT_EQUAL = /(?<=(?:^|[^\\])(?:\\\\)*)\\neq?(?![a-zA-Z])/g;

/**
 * MathLive's spoken form of `latex`, as plain text. MathLive says nothing for
 * `\ne`, so its words go in as text. Nor for `cases`, so they are read as a
 * matrix, which the stored-math grammar doesn't have, and named "cases" again.
 */
const spoken = (latex: string): string =>
  convertLatexToSpeakableText(
    latex
      .replace(NOT_EQUAL, String.raw`\text{ is not equal to }`)
      .replace(CASES, "$1{matrix}"),
  )
    .replace(SPEECH_TAGS, " ")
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
