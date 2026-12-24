import type { MathfieldElement } from "mathlive";
import { checkGrammar } from "@math3d/math-grammar";
import { writeScripts } from "./scriptChars";

/*
 * MathLive (0.111) inserts pasted text as it reads it, so ordinary math from
 * elsewhere, such as `g(t)` or `2*t`, lands outside the stored-math grammar.
 * So a paste is rewritten first. What the rewrites can't bring inside the
 * grammar, such as `\mathrm{e}^2`, stays in the field, or the paste would be
 * lost.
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
  // row's spacing (`\\[2pt]`) and a root's index (`\sqrt[3]{x}`). Also for a row
  // break, whose backslash would seem to escape a bracket after it.
  let text = latex
    .replaceAll("\\\\", ROW_BREAK)
    .replace(/\\left\s*\(/g, ROUND_OPEN)
    .replace(/\\right\s*\)/g, ROUND_CLOSE)
    .replace(/\\left\s*\[/g, SQUARE_OPEN)
    .replace(/\\right\s*\]/g, SQUARE_CLOSE)
    .replace(
      new RegExp(String.raw`(${ROW_BREAK}|\\sqrt\s*)\[([^[\]]*)\]`, "g"),
      `$1${OPTION_OPEN}$2${OPTION_CLOSE}`,
    );
  let before: string;
  do {
    before = text;
    text = text.replace(
      PAIR,
      (pair, head?: string, round?: string, square?: string) => {
        // A fence can't cross a brace: `2*(x^{a)}` would become
        // `2\cdot \left(x^{a\right)}`.
        if (!hasBalancedBraces(round ?? square ?? "")) return pair;
        const fence =
          square === undefined
            ? `${ROUND_OPEN}${round}${ROUND_CLOSE}`
            : `${SQUARE_OPEN}${square}${SQUARE_CLOSE}`;
        return head ? `${head}{${fence}}` : fence;
      },
    );
  } while (text !== before);
  return text.replace(/[\uE000-\uE006]/g, (standIn) => STANDS_FOR[standIn]);
};

/**
 * `latex` with fenced brackets, superscript characters as scripts, and `\cdot`
 * for `*` and mathjs's `.*`. Left alone: the star of `\begin{equation*}`; that
 * of `a\*b`, which would become a line break and the letters "cdot"; and "×",
 * which between vectors means the cross product.
 */
const toGrammarSpelling = (latex: string): string =>
  fencePairs(writeScripts(latex).replace(/(?<!\\)\.?\*(?!\})/g, "\\cdot "));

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
 * Rewrites math pasted into `mf`, then hands it to MathLive's own paste, which
 * makes it one undo step. After `mf.insert`, undoing a "+" typed after the
 * paste takes the paste away too. Returns a function that stops it.
 */
const rewritePastes = (mf: MathfieldElement): (() => void) => {
  const onPaste = (event: ClipboardEvent) => {
    const data = event.clipboardData;
    if (!data || mf.readOnly || mf.mode !== "math") return;
    // A copy from a math field, which carries the field's symbols.
    if (data.getData("application/json+mathlive")) return;
    const text = data.getData("text/plain");
    // MathLive strips "$$" and the like itself, but reads text in backticks as
    // AsciiMath.
    const pasted = text.trim();
    const unquoted = pasted.replace(/^`([^`]*)`$/, "$1");
    // Rewritten, `\begin{cases}(1&t>0)\end{cases}` would leave the grammar.
    const rewritten = checkGrammar(unquoted).ok
      ? unquoted
      : toGrammarSpelling(unquoted);
    if (rewritten === pasted) return;
    const paste = pasteEvent(rewritten);
    // Left to MathLive, unrewritten: from an event with no text it would insert
    // nothing.
    if (!paste) return;
    event.preventDefault();
    event.stopPropagation();
    event.composedPath()[0].dispatchEvent(paste);
  };
  mf.addEventListener("paste", onPaste, { capture: true });
  return () => mf.removeEventListener("paste", onPaste, { capture: true });
};

export { rewritePastes, toGrammarSpelling };
