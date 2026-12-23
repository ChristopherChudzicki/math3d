import type { MathfieldElement } from "mathlive";

/*
 * MathLive (0.111) inserts pasted text as it reads it: plain parentheses stay
 * plain and a `*` stays a `*`, which the stored-math grammar refuses. So a
 * paste is rewritten first, to the one spelling the grammar takes: no idle
 * spaces, `\cdot` for `*`, fenced parentheses. What the rewrites can't bring
 * inside the grammar is pasted as it is, for the field to show as an error.
 *
 * The backend rewrites stored math the same way, in `math_grammar.py` and
 * `parens.py` (webserver/scenes/legacy_scene_utils): a change to one belongs
 * in the other.
 *
 * Each expression reads its text once, left to right, and no quantifier
 * holds another, so the work grows with the text's length.
 */

/** A `\text{…}`, which may hold an escaped brace. Kept as written. */
const TEXT = String.raw`\\text\{(?:\\.|[^{}\\])*\}`;

/** Operators and brackets: a space beside one is idle, with exceptions. */
const BESIDE = String.raw`+\-*/=<>,()\[\]{}|:;!?`;

/** Spaces that separate nothing: beside an operator or bracket, or at an end. */
const IDLE = [
  // Joined, `x_ \pi` is one name and `2. /x` the elementwise `2 ./ x`.
  // A `cases` row keeps the spaces MathLive writes: `a & b\\ -c & d`.
  String.raw`(?<![&_^.])(?<!\\\\) +(?=[${BESIDE}\\])`,
  String.raw`(?<=[${BESIDE}]) +(?![_^&])`,
  String.raw`^\s+|\s+$`,
].join("|");

/** Group 1 is a command whose spaces go, group 2 an idle run. The rest is kept. */
const SPACES = new RegExp(
  [
    TEXT,
    String.raw`\\[^a-zA-Z]`,
    // mathjs reads `2e-` as the start of a number: `2e - 3` keeps its spaces.
    String.raw`(?<=[0-9.])[eE] *[+\-] *`,
    // Joined, `n! = 2` would read as `n != 2`.
    String.raw`(?<=[<>=!]) +(?==)`,
    // A letter, digit, `.`, script or `&` after a command keeps one space.
    String.raw`(\\[a-zA-Z]+) +(?![a-zA-Z0-9._^&])`,
    `(${IDLE})`,
    // Any other run is kept whole, so no run is read twice.
    String.raw`\s+`,
  ].join("|"),
  "g",
);

/** `latex` without its idle spaces. */
const stripSpaces = (latex: string): string =>
  latex.replace(SPACES, (kept: string, command?: string, idle?: string) => {
    if (idle !== undefined) return "";
    return command ?? kept;
  });

/** A `*` or mathjs's elementwise `.*`, and the letter after it, if one is next. */
const STARS = new RegExp(String.raw`(${TEXT})|\.?\*(?=([a-zA-Z])?)`, "g");

/** `latex` with each `*` and `.*` as `\cdot`, and the space a letter after it needs. */
const dotStars = (latex: string): string =>
  latex.replace(STARS, (_match, text?: string, letter?: string) => {
    if (text) return text;
    return letter ? "\\cdot " : "\\cdot";
  });

/**
 * A `\left` or `\right` with its delimiter (groups 1 and 2), a command, an
 * escape such as `\{`, or one character.
 */
const TOKEN =
  /(\\left(?![A-Za-z])(?:\\[A-Za-z]+|\\.|.))|(\\right(?![A-Za-z])(?:\\[A-Za-z]+|\\.|.))|\\[A-Za-z]+|\\.|./gs;

/** Commands whose braces hold text, where a parenthesis is a character. */
const TEXT_COMMANDS = new Set([
  "\\text",
  "\\textrm",
  "\\textbf",
  "\\textit",
  "\\textsf",
  "\\texttt",
  "\\textnormal",
  "\\mbox",
  "\\operatorname",
]);

/** Tokens that end a `cases` cell, or start or end an environment. */
const CELL_BREAKS = new Set(["&", "\\\\", "\\begin", "\\end"]);

/** A brace group or a `\left…\right` fence, and the plain brackets open in it. */
interface Group {
  brace: boolean;
  inText: boolean;
  opens: { bracket: string; index: number; exponent: boolean }[];
}

/**
 * `latex` with each plain `(…)` as `\left(…\right)`, braced if it is an
 * exponent: `x^(2)` becomes `x^{\left(2\right)}`. LaTeX needs a `\left` and
 * its `\right` in one group and one `cases` cell, so only such a pair is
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
    } else if (token === "(" || token === "[") {
      group.opens.push({ bracket: token, index, exponent: before === "^" });
    } else if (token === ")" || token === "]") {
      const open = group.opens.pop();
      if (open?.bracket === "(" && token === ")" && !group.inText) {
        out[open.index] = open.exponent ? "{\\left(" : "\\left(";
        out[index] = open.exponent ? "\\right)}" : "\\right)";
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
  // The stars first: a space before `.*` is beside a command only as `\cdot`.
  fenceParens(stripSpaces(dotStars(latex)));

/** The marks other text puts around math, `$$` first so that `$` leaves none. */
const MATH_MARKS = [
  ["$$", "$$"],
  ["$", "$"],
  ["\\(", "\\)"],
  ["\\[", "\\]"],
];

/**
 * `text` without the marks around it. MathLive's own paste removes them, and
 * `insert` would leave them in an empty field's value.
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

/**
 * Pastes the clipboard's text in the grammar's spelling, in place of
 * MathLive's own paste. Register it in the capture phase, so it runs before
 * MathLive reads the event. Left to MathLive: text the rewrites don't change,
 * a paste into a `\text{}`, and a copy from a math field, which carries the
 * field's symbols. MathLive undoes an insert together with keys of the same
 * kind typed beside it, which it doesn't do for its own paste.
 */
const handlePaste = (mf: MathfieldElement, event: ClipboardEvent) => {
  const data = event.clipboardData;
  if (!data || mf.mode !== "math" || mf.readOnly) return;
  if (data.getData("application/json+mathlive")) return;
  const text = withoutMathMarks(data.getData("text/plain"));
  const rewritten = toGrammarSpelling(text);
  if (rewritten === text) return;
  event.preventDefault();
  event.stopPropagation();
  mf.insert(rewritten);
};

export { handlePaste, toGrammarSpelling };
