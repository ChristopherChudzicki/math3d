import type { MathfieldElement } from "mathlive";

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

/** Whether a space typed now would stand beside another inside a `\text{}`. */
const writesSecondSpace = (mf: MathfieldElement): boolean => {
  if (mf.mode === "text") {
    const [anchor, focus] = mf.selection.ranges[0];
    return (
      latexAt(mf, Math.min(anchor, focus)) === TEXT_SPACE ||
      latexAt(mf, Math.max(anchor, focus) + 1) === TEXT_SPACE
    );
  }
  // MathLive (0.111) writes a space typed in math mode into text one atom
  // away on either side, and writes it twice.
  return [mf.position - 1, mf.position + 1].some((offset) =>
    latexAt(mf, offset).startsWith("\\text{"),
  );
};

const isSwallowed = (mf: MathfieldElement, key: string): boolean => {
  if (key === " ") return writesSecondSpace(mf);
  return mf.mode === "text" ? TEXT_REFUSED.test(key) : MATH_KEYS.has(key);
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

export { handleSwallowedKeydown };
