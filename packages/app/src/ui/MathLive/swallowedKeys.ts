import type { MathfieldElement } from "mathlive";
import { ACCEPTED_CHARS } from "./acceptedChars";
import { latexAt, textSpacesBeside } from "./atoms";
import type { Refusal } from "./grammarVeto";

/*
 * Cancels keys whose text the stored-math grammar refuses, before MathLive
 * handles them. What gets past is undone by grammarVeto.ts, but undoing costs
 * more than the key: it ends MathLive's run of shortcut letters, so that
 * "si#n" gives the letters `sin` and not `\sin`, and it drops the redo steps.
 * Tested with real keys, in mathfield-grammar.test.ts.
 */

/**
 * In math mode `#` and `~` write `\#` and `\~`, and `"` writes itself. The
 * grammar takes the `^{\prime}` that a first `'` writes, but the parser reads
 * no prime, and a second one is a second superscript.
 */
const MATH_KEYS = new Set(['"', "'", "#", "~"]);

/**
 * ASCII punctuation: a `\text{}` holds only letters, digits and single
 * spaces, and MathLive would write `\text{otherwise(}`.
 */
const TEXT_REFUSED = /^[!-/:-@[-`{-~]$/;

/** A typed character outside ASCII. Named keys ("Enter", "Dead") don't match. */
const NON_ASCII = /^\P{ASCII}+$/u;

/**
 * Written as `\cdot`, the grammar's one product sign: MathLive writes "×" as
 * `\times`, which would be refused. A `*` key is the app's shortcut for
 * `\cdot`; this `*` is one inserted with no such key, as by an input method,
 * and MathLive would leave it as `x*`.
 */
const PRODUCT_SIGNS = new Set(["×", "*"]);

/** Whether a space typed now would stand beside another inside a `\text{}`. */
const writesSecondSpace = (mf: MathfieldElement): boolean => {
  if (mf.mode === "text") {
    const { before, after } = textSpacesBeside(mf);
    return before || after;
  }
  // MathLive (0.111) writes a space typed in math mode into text one atom
  // away on either side, and writes it twice: `\text{  otherwise}`.
  return [mf.position - 1, mf.position + 1].some((offset) =>
    latexAt(mf, offset).startsWith("\\text{"),
  );
};

const isSwallowed = (
  mf: MathfieldElement,
  { key, altKey, ctrlKey }: KeyboardEvent,
): boolean => {
  if (key === " ") return writesSecondSpace(mf);
  if (NON_ASCII.test(key)) {
    // On a Mac, Option names a key by a character even where MathLive binds
    // it: option+V is "√", and cancelled it would not insert its `\sqrt{}`.
    // With ctrl too it is AltGr.
    if (altKey && !ctrlKey) return false;
    if (mf.mode === "text") return true;
    return !ACCEPTED_CHARS.has(key) && !PRODUCT_SIGNS.has(key);
  }
  if (mf.mode === "text") return TEXT_REFUSED.test(key);
  return MATH_KEYS.has(key);
};

type OnRefusal = (refusal: Refusal) => void;

/** Cancels a key that would write text outside the stored-math grammar. */
const onKeydown = (
  mf: MathfieldElement,
  event: KeyboardEvent,
  onRefusal: OnRefusal,
) => {
  if (event.isComposing || event.metaKey || mf.readOnly) return;
  // Some Windows browsers report AltGr, which types "~", "{" and "[" on many
  // layouts, as ctrl+alt.
  if (event.ctrlKey && !event.getModifierState("AltGraph")) return;
  if (!isSwallowed(mf, event)) return;
  event.preventDefault();
  event.stopPropagation();
  // Silent, as a backslash is in math (`vetoLatexMode`).
  if (event.key !== "\\") onRefusal({ character: event.key });
};

/**
 * Writes `\cdot` for the product sign `event` announces. Not by `replaceEdit`:
 * a microtask later, an input method's "x*y" would come out as `xy\cdot`. So
 * it fires the `input` that MathLive doesn't, without which the app would keep
 * the value from before the sign.
 */
const writeProduct = (mf: MathfieldElement, event: InputEvent) => {
  event.preventDefault();
  mf.insert("\\cdot", { format: "latex" });
  setTimeout(() =>
    mf.dispatchEvent(
      new InputEvent("input", {
        inputType: "insertText",
        bubbles: true,
        composed: true,
      }),
    ),
  );
};

/**
 * Cancels keys that would write text outside the stored-math grammar into
 * `mf`, calling `onRefusal` with each character, and writes a product sign as
 * `\cdot`. Returns a function that stops it.
 */
const swallowRefusedKeys = (
  mf: MathfieldElement,
  onRefusal: OnRefusal,
): (() => void) => {
  const controller = new AbortController();
  const { signal } = controller;
  mf.addEventListener("keydown", (event) => onKeydown(mf, event, onRefusal), {
    // So that it runs before MathLive's keyboard handling.
    capture: true,
    signal,
  });
  mf.addEventListener(
    "beforeinput",
    (event) => {
      const isProduct =
        event.inputType === "insertText" && PRODUCT_SIGNS.has(event.data ?? "");
      if (isProduct && mf.mode !== "text") writeProduct(mf, event);
    },
    { signal },
  );
  return () => controller.abort();
};

export { swallowRefusedKeys };
