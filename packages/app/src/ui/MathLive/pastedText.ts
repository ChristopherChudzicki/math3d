import type { MathfieldElement } from "mathlive";
import { writeScripts } from "./scriptChars";

/*
 * MathLive (0.111) inserts pasted text as it reads it, so ordinary math from
 * elsewhere, such as `g(t)` or `2*t`, lands outside the stored-math grammar.
 * So a paste is rewritten first. What the rewrites can't bring inside the
 * grammar, such as `\mathrm{e}^2`, stays in the field, or the paste would be
 * lost.
 */

/**
 * `latex` with each plain `(…)` or `[…]` as a `\left…\right` fence, from the
 * innermost out, and braced if it is a script or under a root: the grammar
 * refuses `x^\left(2\right)`.
 */
const fencePairs = (latex: string): string => {
  // Stand-ins, so that these are not matched: a fence, and the brackets of a
  // row's spacing (`\\[2pt]`) or a root's index (`\sqrt[3]{x}`). A row break is
  // one too, or its backslash would escape the bracket after it.
  let text = latex
    .replaceAll("\\\\", "⏎")
    .replace(/\\left\s*\(/g, "⟮")
    .replace(/\\right\s*\)/g, "⟯")
    .replace(/\\left\s*\[/g, "⟦")
    .replace(/\\right\s*\]/g, "⟧")
    .replace(/(⏎|\\sqrt\s*)\[([^[\]]*)\]/g, "$1⦗$2⦘");
  let before: string;
  do {
    before = text;
    text = text.replace(
      /(?:(\^|_|\\sqrt)\s*)?(?<!\\)(?:\(([^()[\]]*)(?<!\\)\)|\[([^()[\]]*)(?<!\\)\])/g,
      (_pair, head?: string, round?: string, square?: string) => {
        const fence = square === undefined ? `⟮${round}⟯` : `⟦${square}⟧`;
        return head ? `${head}{${fence}}` : fence;
      },
    );
  } while (text !== before);
  return text
    .replaceAll("⟮", "\\left(")
    .replaceAll("⟯", "\\right)")
    .replaceAll("⟦", "\\left[")
    .replaceAll("⟧", "\\right]")
    .replaceAll("⦗", "[")
    .replaceAll("⦘", "]")
    .replaceAll("⏎", "\\\\");
};

/**
 * `latex` with fenced brackets, superscript characters as scripts, and
 * `\cdot` for `*` and mathjs's `.*`. Not for the star of `\begin{equation*}`,
 * nor of `a\*b`, which would become a line break and the letters "cdot"; nor
 * for a "×", which between vectors means the cross product.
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

/** Inserts `text`, reported as a paste so that `keepInGrammar` lets it stay. */
const insertPasted = (mf: MathfieldElement, text: string) => {
  const report = (type: string) =>
    mf.dispatchEvent(
      new InputEvent(type, {
        inputType: "insertFromPaste",
        bubbles: true,
        composed: true,
      }),
    );
  report("beforeinput");
  mf.insert(text, { silenceNotifications: true });
  report("input");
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
    const unquoted = text.trim().replace(/^`([^`]*)`$/, "$1");
    const rewritten = toGrammarSpelling(unquoted);
    if (rewritten === unquoted) return;
    event.preventDefault();
    event.stopPropagation();
    const paste = pasteEvent(rewritten);
    // Without the text, MathLive would insert nothing, and the paste be lost.
    if (paste) event.composedPath()[0].dispatchEvent(paste);
    else insertPasted(mf, rewritten);
  };
  mf.addEventListener("paste", onPaste, { capture: true });
  return () => mf.removeEventListener("paste", onPaste, { capture: true });
};

export { rewritePastes, toGrammarSpelling };
