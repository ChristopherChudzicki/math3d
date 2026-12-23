import type { MathfieldElement } from "mathlive";
import { replaceEdit } from "./replaceEdit";

/*
 * Keys whose text the stored-math grammar refuses are cancelled before
 * MathLive handles them, so nothing typed leaves the field outside the
 * grammar. The E2E tests in mathfield-grammar.test.ts press every printable
 * ASCII key in each mode.
 */

/**
 * In math mode `#` and `~` write `\#` and `\~`, a second `'` writes a second
 * superscript, and `"` writes itself where MathLive's binding for it (a
 * switch to text mode) isn't active.
 */
const MATH_KEYS = new Set(['"', "'", "#", "~"]);

/**
 * ASCII punctuation: a `\text{}` holds only letters, digits and single
 * spaces. Other characters are left to MathLive: with alt held, a Mac names
 * the key by one (shift+alt+T, which leaves text mode, is "ˇ").
 */
const TEXT_REFUSED = /^[!-/:-@[-`{-~]$/;

const TEXT_SPACE = "\\text{ }";

const latexAt = (mf: MathfieldElement, offset: number) =>
  mf.getElementInfo(offset)?.latex ?? "";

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

/** A fence with a brace on both sides, in either spelling. */
const BRACE_FENCE = /^\\left(\\lbrace|\\\{).*\\right(\\rbrace|\\\})$/s;

/**
 * The LaTeX of the atom whose group holds the caret: the first atom to the
 * right that is less deep, since an atom's offset follows its children's
 * (closers.ts).
 */
const holderLatex = (mf: MathfieldElement): string => {
  const depth = (offset: number) => mf.getElementInfo(offset)?.depth ?? 0;
  for (let offset = mf.position + 1; offset <= mf.lastOffset; offset += 1) {
    if (depth(offset) < depth(mf.position)) return latexAt(mf, offset);
  }
  return "";
};

/**
 * Whether a `|` typed now would be set-builder notation: with the caret
 * directly inside braces, MathLive (0.111) writes `\,\middle{\vert}\,`.
 */
const writesMiddleBar = (mf: MathfieldElement): boolean =>
  mf.selectionIsCollapsed && BRACE_FENCE.test(holderLatex(mf));

const isSwallowed = (mf: MathfieldElement, key: string): boolean => {
  if (key === " ") return writesSecondSpace(mf);
  if (mf.mode === "text") return TEXT_REFUSED.test(key);
  return MATH_KEYS.has(key) || (key === "|" && writesMiddleBar(mf));
};

/**
 * Cancels a key that would write text outside the stored-math grammar.
 * Register it in the capture phase, so it runs before MathLive's keyboard
 * handling.
 */
const handleSwallowedKeydown = (mf: MathfieldElement, event: KeyboardEvent) => {
  if (event.isComposing || event.metaKey) return;
  // Windows reports AltGr, which types "~", "{" and "[" on many layouts, as
  // ctrl+alt.
  if (event.ctrlKey && !event.getModifierState("AltGraph")) return;
  if (!isSwallowed(mf, event.key)) return;
  event.preventDefault();
  event.stopPropagation();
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
 * Cancels a bracket about to be written into a `\text{}`: the virtual
 * keyboard's bracket keys send no keydown, and MathLive types them in the
 * field's mode. And widens a deletion that would leave two of a `\text{}`'s
 * spaces side by side, so that it takes one of them.
 */
const handleSwallowedBeforeInput = (
  mf: MathfieldElement,
  event: InputEvent,
) => {
  if (mf.mode === "text" && event.inputType === "insertText") {
    if (/^[()[\]]$/.test(event.data ?? "")) event.preventDefault();
    return;
  }
  const range = deletionBetweenSpaces(mf, event.inputType);
  if (!range) return;
  replaceEdit(event, () => {
    // eslint-disable-next-line no-param-reassign
    mf.selection = { ranges: [range] };
    mf.executeCommand("deleteBackward");
  });
};

export { handleSwallowedBeforeInput, handleSwallowedKeydown, textSpacesBeside };
