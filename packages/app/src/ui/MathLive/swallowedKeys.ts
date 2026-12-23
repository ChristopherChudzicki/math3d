import type { MathfieldElement } from "mathlive";
import { ACCEPTED_CHARS } from "./acceptedChars";
import { latexAt, select } from "./atoms";
import type { Refusal } from "./grammarVeto";
import { replaceEdit } from "./replaceEdit";

/*
 * Keys whose text the stored-math grammar refuses are cancelled before
 * MathLive handles them, so nothing typed leaves the field outside the
 * grammar. Tested with real keys, in mathfield-grammar.test.ts.
 */

/**
 * In math mode `#` and `~` write `\#` and `\~`, a second `'` writes a second
 * superscript, and `"` writes itself.
 */
const MATH_KEYS = new Set(['"', "'", "#", "~"]);

/**
 * ASCII punctuation: a `\text{}` holds only letters, digits and single
 * spaces.
 */
const TEXT_REFUSED = /^[!-/:-@[-`{-~]$/;

/** A key that types something outside ASCII: the others have ASCII names. */
const NON_ASCII = /^\P{ASCII}+$/u;

/**
 * Signs MathLive writes as something other than the grammar's one product
 * sign. A typed `*` is an inline shortcut for that one; this `*` comes from an
 * input method or a phone, with no keydown.
 */
const PRODUCT_SIGNS = new Set(["×", "*"]);

/** The LaTeX of a space inside a `\text{}`. */
const TEXT_SPACE = "\\text{ }";

/** Whether a `\text{}`'s space is just before the selection, and after it. */
const textSpacesBeside = (mf: MathfieldElement) => {
  const [anchor, focus] = mf.selection.ranges[0];
  return {
    before: latexAt(mf, Math.min(anchor, focus)) === TEXT_SPACE,
    after: latexAt(mf, Math.max(anchor, focus) + 1) === TEXT_SPACE,
  };
};

/** Whether a space typed now would stand beside another inside a `\text{}`. */
const writesSecondSpace = (mf: MathfieldElement): boolean => {
  if (mf.mode === "text") {
    const { before, after } = textSpacesBeside(mf);
    return before || after;
  }
  // MathLive (0.111) writes a space typed in math mode into text one atom
  // away on either side, and writes it twice.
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
    // With Option held a Mac names the key by a character even where MathLive
    // has a binding for it: option+V is "√". With ctrl too it is AltGr.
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
  // Windows reports AltGr, which types "~", "{" and "[" on many layouts, as
  // ctrl+alt.
  if (event.ctrlKey && !event.getModifierState("AltGraph")) return;
  if (!isSwallowed(mf, event)) return;
  event.preventDefault();
  event.stopPropagation();
  // A backslash does nothing in math either, and says nothing there.
  if (event.key !== "\\") onRefusal({ character: event.key });
};

/**
 * What a Backspace or Delete (`inputType`) of the one atom between two spaces
 * of a `\text{}` takes: the atom and the space beyond it, so that the spaces
 * don't meet. Null for any other deletion.
 */
const deletionBetweenSpaces = (
  mf: MathfieldElement,
  inputType: string,
): [number, number] | null => {
  if (!mf.selectionIsCollapsed) return null;
  const { position } = mf;
  const spaces = (...offsets: number[]) =>
    offsets.every((offset) => latexAt(mf, offset) === TEXT_SPACE);
  if (inputType === "deleteContentBackward") {
    return spaces(position - 1, position + 1) ? [position - 2, position] : null;
  }
  if (inputType === "deleteContentForward") {
    return spaces(position, position + 2) ? [position, position + 2] : null;
  }
  return null;
};

/**
 * Writes `\cdot` in place of the product sign `event` announces. At once, so
 * that it stays in order with the characters an input method adds with it.
 * MathLive fires no `input` for a change made while it dispatches
 * `beforeinput`, so this fires one, from a timer as MathLive does.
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
 * Cancels a bracket about to be written into a `\text{}`: the virtual
 * keyboard's bracket keys send no keydown, and MathLive types them in the
 * field's mode. Writes a product sign as `\cdot`. And widens a deletion that
 * would leave two of a `\text{}`'s spaces side by side, so that it takes one of
 * them.
 */
const onBeforeInput = (
  mf: MathfieldElement,
  event: InputEvent,
  onRefusal: OnRefusal,
) => {
  // The browser's own, for the input that MathLive reads keys from, comes
  // before the one MathLive fires.
  if (event.isTrusted) return;
  if (event.inputType === "insertText") {
    const character = event.data ?? "";
    if (mf.mode !== "text") {
      if (PRODUCT_SIGNS.has(character)) writeProduct(mf, event);
    } else if (/^[()[\]]$/.test(character)) {
      event.preventDefault();
      onRefusal({ character });
    }
    return;
  }
  const range = deletionBetweenSpaces(mf, event.inputType);
  if (!range) return;
  replaceEdit(event, () => {
    select(mf, ...range);
    mf.executeCommand("deleteBackward");
  });
};

/**
 * Keeps what typing writes into `mf` inside the stored-math grammar, and calls
 * `onRefusal` with each character it cancels. Returns a function that stops it.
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
    (event) => onBeforeInput(mf, event, onRefusal),
    { signal },
  );
  return () => controller.abort();
};

export { swallowRefusedKeys, TEXT_SPACE, textSpacesBeside };
