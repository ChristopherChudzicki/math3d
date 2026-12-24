import type { MathfieldElement } from "mathlive";
import { writeScripts } from "./scriptChars";

/*
 * MathLive (0.111) inserts pasted text as it reads it, so ordinary math from
 * elsewhere, such as `g(t)` or `2*t`, lands outside the stored-math grammar.
 * So a paste is rewritten first. What the rewrites can't bring inside the
 * grammar stays in the field, which shows it as an error.
 */

/**
 * `latex` with each plain `(…)` as `\left(…\right)`, from the innermost out,
 * and braced if it is a script or under a root: the grammar refuses
 * `x^\left(2\right)`.
 */
const fenceParens = (latex: string): string => {
  // Stand-ins, so that a pair already fenced is not matched again.
  let text = latex.replaceAll("\\left(", "⟮").replaceAll("\\right)", "⟯");
  let before: string;
  do {
    before = text;
    text = text.replace(
      /(?:(\^|_|\\sqrt)\s*)?(?<!\\)\(([^()]*)(?<!\\)\)/g,
      (_pair, head: string | undefined, body: string) =>
        head ? `${head}{⟮${body}⟯}` : `⟮${body}⟯`,
    );
  } while (text !== before);
  return text.replaceAll("⟮", "\\left(").replaceAll("⟯", "\\right)");
};

/**
 * `latex` with fenced parentheses, superscript characters as scripts, and
 * `\cdot` for `*` and mathjs's `.*`, but not in `\begin{equation*}`.
 */
const toGrammarSpelling = (latex: string): string =>
  fenceParens(writeScripts(latex).replace(/\.?\*(?!\})/g, "\\cdot "));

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
    // Of the marks around math, MathLive's paste drops the others, as "$$".
    const unquoted = text.trim().replace(/^`([^`]*)`$/, "$1");
    const rewritten = toGrammarSpelling(unquoted);
    if (rewritten === unquoted) return;
    event.preventDefault();
    event.stopPropagation();
    // In a new event, since a paste's own data can't be written.
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", rewritten);
    event
      .composedPath()[0]
      .dispatchEvent(
        new ClipboardEvent("paste", { clipboardData, cancelable: true }),
      );
  };
  mf.addEventListener("paste", onPaste, { capture: true });
  return () => mf.removeEventListener("paste", onPaste, { capture: true });
};

export { rewritePastes, toGrammarSpelling };
