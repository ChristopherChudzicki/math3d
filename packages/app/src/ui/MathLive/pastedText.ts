import type { MathfieldElement } from "mathlive";
import { TEXT_CHARS, textSpacesBeside } from "./atoms";
import type { Refusal } from "./grammarVeto";

/*
 * MathLive (0.111) inserts pasted text as it reads it, so ordinary math from
 * elsewhere, such as `g(t)`, `2*t` or `a + b`, lands outside the stored-math
 * grammar. So a paste is rewritten first, to the one spelling the grammar
 * takes: fenced parentheses, `\cdot` for `*`, no idle spaces. What the
 * rewrites can't bring inside the grammar is pasted as it is, for the field to
 * show as an error.
 *
 * The backend's rewrite of stored math (`math_grammar.py` and `parens.py` in
 * webserver/scenes/legacy_scene_utils) has the same three steps, and the two
 * agree on a `*` between factors and on a plain pair in one group and cell.
 * They differ elsewhere: the backend keeps each space whose loss would change
 * what a stored scene means (`2e - 3`) and pairs a stored `\left(` with a
 * plain `)`; only this module reads `\operatorname*`, `\bigl(` and `x_(…)`.
 *
 * Each expression reads its text once, left to right, and no quantifier
 * holds another, so the work grows with the text's length.
 */

/** A `\text{…}`, which may hold an escaped brace. Kept as written. */
const TEXT = String.raw`\\text\{(?:\\.|[^{}\\])*\}`;

/**
 * A `*` or mathjs's elementwise `.*`. Group 1 is what holds a `*` that is no
 * product: text, a starred environment's name, `\operatorname*`, an escape.
 */
const STARS = new RegExp(
  [
    `(${TEXT}`,
    String.raw`\\(?:begin|end)\{[a-zA-Z]+\*\}`,
    String.raw`\\operatorname\*`,
    String.raw`\\[^a-zA-Z])`,
    String.raw`\.?\*`,
  ].join("|"),
  "g",
);

/**
 * `latex` with each `*` and `.*` as `\cdot `, whose space `stripSpaces` drops
 * unless a letter follows.
 */
const dotStars = (latex: string): string =>
  latex.replace(STARS, (_match, kept?: string) => kept ?? "\\cdot ");

/**
 * Kept: text, an escape, one space between a command and a letter (groups 1
 * and 2), and the space between two names or numbers. Group 3 is the rest.
 */
const SPACES = new RegExp(
  [
    TEXT,
    String.raw`(\\[a-zA-Z]+)\s+(?=([a-zA-Z])?)`,
    String.raw`\\[^a-zA-Z]`,
    String.raw`(?<=[a-zA-Z0-9.])\s+(?=[a-zA-Z0-9.])`,
    String.raw`(\s+)`,
  ].join("|"),
  "g",
);

/**
 * `latex` without its idle spaces, line breaks and tabs. MathLive drops them
 * too, at the next key, even where that changes the meaning: `2e - 3`.
 */
const stripSpaces = (latex: string): string =>
  latex.replace(
    SPACES,
    (kept: string, command?: string, letter?: string, idle?: string) => {
      if (command) return letter ? `${command} ` : command;
      return idle === undefined ? kept : "";
    },
  );

/**
 * A `\left` or `\right` with its delimiter (groups 1 and 2), a command, an
 * escape such as `\{`, or one character.
 */
const TOKEN =
  /(\\left(?![A-Za-z])(?:\\[A-Za-z]+|\\.|.))|(\\right(?![A-Za-z])(?:\\[A-Za-z]+|\\.|.))|\\[A-Za-z]+|\\.|./gs;

/** Commands whose braces hold text, where a parenthesis is a character. */
const TEXT_COMMANDS = new Set(["\\text", "\\operatorname"]);

/** Tokens that end a `cases` cell, or start or end an environment. */
const CELL_BREAKS = new Set(["&", "\\\\", "\\begin", "\\end"]);

/**
 * What takes one argument. A fence after one is braced: the grammar refuses
 * `x^\left(2\right)`.
 */
const TAKES_ARGUMENT = new Set(["^", "_", "\\sqrt"]);

/** `\bigl` and its family: the bracket after one is its delimiter. */
const SIZE = /^\\[Bb]igg?[lrm]?$/;

/** A brace group or a `\left…\right` fence, and its open plain brackets. */
interface Group {
  brace: boolean;
  inText: boolean;
  opens: { bracket: string; index: number; braced: boolean }[];
}

/**
 * `latex` with each plain `(…)` as `\left(…\right)`, braced if it is a script
 * or under a root: `x^(2)` becomes `x^{\left(2\right)}`. LaTeX needs a `\left`
 * and its `\right` in one group and one `cases` cell, so only such a pair is
 * fenced. Text whose braces or fences don't balance is returned as it is.
 */
const fenceParens = (latex: string): string => {
  const tokens = Array.from(latex.matchAll(TOKEN));
  const out = tokens.map(([token]) => token);
  const groups: Group[] = [{ brace: true, inText: false, opens: [] }];
  // The last token that isn't a space: `x^ (2)` is still an exponent.
  let before = "";
  for (let index = 0; index < tokens.length; index += 1) {
    const [token, left, right] = tokens[index];
    const group = groups[groups.length - 1];
    if (token === "{") {
      const inText = group.inText || TEXT_COMMANDS.has(before);
      groups.push({ brace: true, inText, opens: [] });
    } else if (left) {
      groups.push({ brace: false, inText: group.inText, opens: [] });
    } else if (SIZE.test(before)) {
      // Neither opens nor closes a pair.
    } else if (token === "(" || token === "[") {
      const braced = TAKES_ARGUMENT.has(before);
      group.opens.push({ bracket: token, index, braced });
    } else if (token === ")" || token === "]") {
      const open = group.opens.pop();
      if (open?.bracket === "(" && token === ")" && !group.inText) {
        out[open.index] = open.braced ? "{\\left(" : "\\left(";
        out[index] = open.braced ? "\\right)}" : "\\right)";
      }
    } else if (token === "}" || right) {
      if (groups.length === 1 || group.brace !== (token === "}")) return latex;
      groups.pop();
    } else if (CELL_BREAKS.has(token)) {
      // A bracket open before a cell break can't be fenced.
      group.opens = [];
    }
    if (token.trim() && token !== "\\ ") before = token;
  }
  return groups.length === 1 ? out.join("") : latex;
};

/** `latex` in the grammar's spelling, as far as the three rewrites reach. */
const toGrammarSpelling = (latex: string): string =>
  // The stars first: `stripSpaces` reads the `\cdot` each becomes.
  fenceParens(stripSpaces(dotStars(latex)));

/**
 * The marks other text puts around math, `$$` first so that `$` leaves none.
 * MathLive's own paste removes each of them.
 */
const MATH_MARKS = [
  ["$$", "$$"],
  ["$", "$"],
  ["\\(", "\\)"],
  ["\\[", "\\]"],
  ["`", "`"],
  ...["math", "displaymath", "equation", "equation*"].map((name) => [
    `\\begin{${name}}`,
    `\\end{${name}}`,
  ]),
];

/**
 * `text` without the marks around it: `insert` leaves them in an empty
 * field's value, as `$$h(v)$$`, which the grammar refuses.
 */
const withoutMathMarks = (text: string): string => {
  const trimmed = text.trim();
  const marks = MATH_MARKS.find(
    ([open, close]) =>
      trimmed.length >= open.length + close.length &&
      trimmed.startsWith(open) &&
      trimmed.endsWith(close),
  );
  if (!marks) return text;
  return trimmed.slice(marks[0].length, trimmed.length - marks[1].length);
};

/** Characters a `\text{}` doesn't hold, but for white space. */
const NOT_IN_TEXT = new RegExp(`[^${TEXT_CHARS}\\s]`, "gu");

/**
 * What of `text` a `\text{}` holds at the caret, as `swallowedKeys.ts` has it
 * for typing: letters, digits, and spaces that touch no other space. MathLive
 * would paste " if (t > 0)" whole, as `\text{otherwise if (t > 0)}`.
 */
const toTextSpelling = (mf: MathfieldElement, text: string): string => {
  const beside = textSpacesBeside(mf);
  let kept = text.replace(NOT_IN_TEXT, "").replace(/\s+/g, " ");
  if (beside.before) kept = kept.replace(/^ /, "");
  if (beside.after) kept = kept.replace(/ $/, "");
  return kept;
};

type PasteHandlers = {
  /** Called after each paste made here: MathLive reports it as typed text. */
  onPasted: () => void;
  /**
   * Called with the first character, other than a space, that a paste into a
   * `\text{}` drops.
   */
  onRefusal: (refusal: Refusal) => void;
};

/**
 * Pastes the clipboard's text in the grammar's spelling, in place of
 * MathLive's own paste. Left to MathLive: text the rewrites don't change,
 * and in math mode a copy from a math field, which carries the field's
 * symbols. MathLive undoes an insert together with keys of the same kind
 * typed beside it, which it doesn't do for its own paste.
 */
const onPaste = (
  mf: MathfieldElement,
  event: ClipboardEvent,
  { onPasted, onRefusal }: PasteHandlers,
) => {
  const data = event.clipboardData;
  if (!data || mf.readOnly) return;
  const inText = mf.mode === "text";
  if (!inText && mf.mode !== "math") return;
  if (!inText && data.getData("application/json+mathlive")) return;
  const plain = data.getData("text/plain");
  const text = inText ? plain : withoutMathMarks(plain);
  const rewritten = inText ? toTextSpelling(mf, text) : toGrammarSpelling(text);
  if (rewritten === text) return;
  event.preventDefault();
  event.stopPropagation();
  const [character] = inText ? text.match(NOT_IN_TEXT) ?? [] : [];
  if (character) onRefusal({ character });
  // An empty insert would still delete a selection, from between two spaces.
  if (inText && !rewritten) return;
  mf.insert(rewritten, { mode: inText ? "text" : "math" });
  onPasted();
};

/**
 * Rewrites what is pasted into `mf`, before MathLive reads the event. Returns
 * a function that stops it.
 */
const rewritePastes = (
  mf: MathfieldElement,
  handlers: PasteHandlers,
): (() => void) => {
  const listener = (event: ClipboardEvent) => onPaste(mf, event, handlers);
  mf.addEventListener("paste", listener, { capture: true });
  return () => mf.removeEventListener("paste", listener, { capture: true });
};

export { rewritePastes, toGrammarSpelling };
