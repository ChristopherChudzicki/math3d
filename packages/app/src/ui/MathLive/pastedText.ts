import type { MathfieldElement } from "@math3d/math-live";
import { checkGrammar } from "@math3d/math-grammar";
import { FUNCTION_ARITY } from "@math3d/parser";
import { replaceExtraBraces } from "./extraBraces";
import { writeScripts } from "./scriptChars";

/*
 * MathLive (0.111) inserts pasted text as it reads it, so ordinary math from
 * elsewhere, such as `g(t)` or `2*t`, lands outside the stored-math grammar.
 * So a paste is rewritten first. What the rewrites can't bring inside the
 * grammar, such as `\mathrm{e}^2`, stays in the field, or the paste would be
 * lost. It goes in as MathLive spells it, so that the stored text is the text
 * the field shows.
 */

// Private-use characters, since math is not written with them.
const ROW_BREAK = "\uE000";
const ROUND_OPEN = "\uE001";
const ROUND_CLOSE = "\uE002";
const SQUARE_OPEN = "\uE003";
const SQUARE_CLOSE = "\uE004";
const OPTION_OPEN = "\uE005";
const OPTION_CLOSE = "\uE006";

const STANDS_FOR: Record<string, string> = {
  [ROW_BREAK]: "\\\\",
  [ROUND_OPEN]: "\\left(",
  [ROUND_CLOSE]: "\\right)",
  [SQUARE_OPEN]: "\\left[",
  [SQUARE_CLOSE]: "\\right]",
  [OPTION_OPEN]: "[",
  [OPTION_CLOSE]: "]",
};

/** A bracket's size, such as the `\bigl` of `\bigl(x\bigr)`, if it has one. */
const SIZE = String.raw`(?:\\[bB]igg?[lrm]?\s*)?`;
// Lazy, or it would take in the closing bracket's size.
const BODY = String.raw`([^()[\]]*?)`;
/** An innermost `(…)` or `[…]`, with the "^", "_" or root it follows. */
const PAIR = new RegExp(
  String.raw`(?:(\^|_|\\sqrt)\s*)?(?<!\\)${SIZE}(?:\(${BODY}${SIZE}(?<!\\)\)|\[${BODY}${SIZE}(?<!\\)\])`,
  "g",
);

/** Whether each brace in `latex` has its partner there too. */
const hasBalancedBraces = (latex: string): boolean => {
  let depth = 0;
  const braces = latex.match(/(?<!\\)[{}]/g) ?? [];
  const isNeverBelow = braces.every((brace) => {
    depth += brace === "{" ? 1 : -1;
    return depth >= 0;
  });
  return isNeverBelow && depth === 0;
};

/**
 * `latex` with each plain `(…)` or `[…]` as a `\left…\right` fence, from the
 * innermost out, and braced if it is a script or under a root: the grammar
 * refuses `x^\left(2\right)`. A size goes with its pair, or `\bigl(x\bigr)`
 * would give `\bigl\left(x\bigr\right)`.
 */
const fencePairs = (latex: string): string => {
  // A stand-in already there would come out as LaTeX: U+E005 as a "[".
  if (/[\uE000-\uE006]/.test(latex)) return latex;
  // Stand-ins for what is not to be matched: fences, and the brackets of a
  // root's index (`\sqrt[3]{x}`). Also for a row break, whose backslash would
  // seem to escape a bracket after it.
  let text = latex
    .replaceAll("\\\\", ROW_BREAK)
    .replace(/\\left\s*\(/g, ROUND_OPEN)
    .replace(/\\right\s*\)/g, ROUND_CLOSE)
    .replace(/\\left\s*\[/g, SQUARE_OPEN)
    .replace(/\\right\s*\]/g, SQUARE_CLOSE)
    .replace(/(\\sqrt\s*)\[([^[\]]*)\]/g, `$1${OPTION_OPEN}$2${OPTION_CLOSE}`);
  let before: string;
  do {
    before = text;
    text = text.replace(
      PAIR,
      (pair, head?: string, round?: string, square?: string) => {
        // A fence can't cross a brace: `2*(x^{a)}` would become
        // `2\cdot \left(x^{a\right)}`.
        const inner = round ?? square ?? "";
        if (!hasBalancedBraces(inner)) return pair;
        const fence =
          square === undefined
            ? `${ROUND_OPEN}${inner}${ROUND_CLOSE}`
            : `${SQUARE_OPEN}${inner}${SQUARE_CLOSE}`;
        return head ? `${head}{${fence}}` : fence;
      },
    );
  } while (text !== before);
  return text.replace(/[\uE000-\uE006]/g, (standIn) => STANDS_FOR[standIn]);
};

/** The space after a row break, as in `\\[4pt]`: the grammar has none. */
const ROW_SPACING = /(?<=\\\\)\s*\[-?[\d.]+\s*[a-z]{2}\]/g;

/**
 * What a `\cdot` later in the text could change: a division, a function with no
 * brackets, or a `\frac` with no braces. `k/t u` is k/(t u), and `k/t\cdot u`
 * would be ku/t; `\sin x\cdot y` would be sin(x) y.
 */
const REACHES_PAST_SPACE = new RegExp(
  [
    String.raw`[/÷]|\\div|\\[dt]?frac\s*[a-zA-Z\d]`,
    String.raw`(?:\\(?:${Object.keys(FUNCTION_ARITY).join("|")})(?![a-zA-Z])|\\operatorname\s*\{[^{}]*\})`,
  ].join("|") +
    // A power may come before the brackets: `\sin^{2}(x)`.
    String.raw`(?!\s*(?:\^\s*(?:\{[^{}]*\}|\w)\s*)?(?:[({[]|\\left|\\[bB]ig))`,
);

/**
 * A name, and the space after it if a name or number is next: `x y`. Or the
 * number of `2 e+1`, which would be `2e+1`. The other alternatives match what is
 * to be left alone, such as `x_{a b}`, one name.
 */
const SPACED_FACTOR =
  /(?:\\(?:text[a-z]*|mbox|operatorname)|_)\s*\{[^{}]*\}|\\(?:[a-zA-Z]+|.)|([a-zA-Z][a-zA-Z\d]*|\d(?=\s+[eE]\s*[-+\d]))\s+(?=[a-zA-Z\d])/g;

/** `latex` with `x y` as `x\cdot y`: MathLive drops the space, for a name `xy`. */
const dotSpacedFactors = (latex: string): string => {
  const end = latex.search(REACHES_PAST_SPACE);
  return latex.replace(
    SPACED_FACTOR,
    (match, factor: string | undefined, at: number) =>
      factor && (end < 0 || at < end) ? `${factor}\\cdot ` : match,
  );
};

/**
 * `latex` with fenced brackets, superscript characters as scripts, no spacing
 * between rows, and `\cdot` for `*`, mathjs's `.*` and the space of `x y`. Left
 * alone: the star of `\begin{equation*}`; that of `a\*b`, which would become a
 * line break and the letters "cdot"; and "×", which between vectors means the
 * cross product.
 */
const toGrammarSpelling = (latex: string): string => {
  const unspaced = dotSpacedFactors(latex.replace(ROW_SPACING, ""));
  return fencePairs(
    writeScripts(unspaced).replace(/(?<!\\)\.?\*(?!\})/g, "\\cdot "),
  );
};

/**
 * `latex` as MathLive writes it, without the spaces it ignores: `2 é + 1` as
 * `2é+1`. A field keeps text pasted into it when empty as it came until the
 * next edit, and an error about that text's space would be about one the field
 * doesn't show. Read from a field of its own, in the document: one outside it
 * gives "". A new one each time: one that has held a `\begin{align}` puts all
 * later text inside it.
 */
const asMathLiveSpells = (latex: string): string => {
  const field = document.createElement("math-field");
  field.style.display = "none";
  document.body.append(field);
  field.setValue(latex);
  const spelled = field.getValue("latex-unstyled");
  field.remove();
  return spelled;
};

/**
 * A paste of `text`, in a new event, since a paste's own data can't be written.
 * Firefox (155) ignores `clipboardData` here, and takes `data` and `dataType`,
 * which other browsers ignore. Null if this browser takes neither.
 */
const pasteEvent = (text: string): ClipboardEvent | null => {
  const clipboardData = new DataTransfer();
  clipboardData.setData("text/plain", text);
  const init: ClipboardEventInit & { data: string; dataType: string } = {
    clipboardData,
    data: text,
    dataType: "text/plain",
    cancelable: true,
  };
  const event = new ClipboardEvent("paste", init);
  return event.clipboardData?.getData("text/plain") === text ? event : null;
};

/**
 * `pasted` as it goes into a field: in the grammar's spelling, or as MathLive
 * spells it if that leaves it outside the grammar. Extra braces go last: before
 * MathLive drops a space or a `\displaystyle`, the grammar stops at those.
 */
const inFieldSpelling = (pasted: string): string => {
  // MathLive strips "$$" and the like itself, but reads text in backticks as
  // AsciiMath.
  const unquoted = pasted.replace(/^`([^`]*)`$/, "$1");
  // Rewritten, `\begin{cases}(1&t>0)\end{cases}` would leave the grammar.
  const rewritten = checkGrammar(unquoted).ok
    ? unquoted
    : toGrammarSpelling(unquoted);
  return checkGrammar(rewritten).ok
    ? rewritten
    : replaceExtraBraces(asMathLiveSpells(rewritten));
};

/**
 * Rewrites math pasted into `mf`, then hands it to MathLive's own paste, which
 * makes it one undo step. After `mf.insert`, undoing a "+" typed after the
 * paste takes the paste away too. Returns a function that stops it.
 */
const rewritePastes = (mf: MathfieldElement): (() => void) => {
  let isSending = false;
  const onPaste = (event: ClipboardEvent) => {
    // MathLive sends each paste to the field again, in an event of its own:
    // this one's too. Respelled each time, `\href{http://a.b}{y} + 1` would go
    // in as `\href{}`.
    if (isSending || mf.readOnly || mf.mode !== "math") return;
    const data = event.clipboardData;
    // A copy from a math field carries the field's symbols.
    if (!data || data.getData("application/json+mathlive")) return;
    const pasted = data.getData("text/plain");
    const spelled = inFieldSpelling(pasted.trim());
    // Left to MathLive, unrewritten: from an event with no text it would insert
    // nothing.
    const paste = spelled === pasted ? null : pasteEvent(spelled);
    // The element in focus, where the browser sends a paste. MathLive's Paste
    // key sends its paste to the field itself.
    const sink = mf.shadowRoot?.activeElement;
    if (!paste || !sink) return;
    event.preventDefault();
    event.stopPropagation();
    isSending = true;
    sink.dispatchEvent(paste);
    isSending = false;
  };
  mf.addEventListener("paste", onPaste, { capture: true });
  return () => mf.removeEventListener("paste", onPaste, { capture: true });
};

export { rewritePastes, toGrammarSpelling };
