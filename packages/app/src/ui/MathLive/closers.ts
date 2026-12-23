import type { MathfieldElement } from "mathlive";
import { setCaret } from "./atoms";

/*
 * MathLive mishandles a ")" or "]" typed at the end of a fraction, root or
 * script inside a fence: "[1/2]" gives "[1/2]]", and "[(1/2)" closes the "["
 * with ")" (https://github.com/arnog/mathlive/issues/3178). Typed directly
 * inside the fence it closes it, so this module moves the caret there first.
 * A mismatched closer, or anything it can't read for sure, is left to MathLive.
 *
 * It reads the caret's surroundings from `getElementInfo` and relies on two
 * things MathLive (0.111) doesn't document: an atom's offset follows its
 * children's, and a script on a letter or number is its own atom whose LaTeX
 * starts with "_" or "^". The E2E tests in mathfield.test.ts catch a change to
 * either.
 *
 * Not handled:
 * - The virtual keyboard's ")" and "]" (keyboards.ts) send no keydown, so
 *   MathLive handles them alone.
 * - A closer typed at the end of a numerator, of the subscript in "x_1^2", or
 *   of a script on an operator such as "\sin", which sits on the operator's
 *   atom.
 *
 * A closed "\right]" is typed over by "]", as MathLive does with the caret
 * directly inside the fence.
 */

const STEP_OUT_OF = /^(\\[dt]?frac|\\sqrt|[\^_])/;
/**
 * The fence each closer closes. MathLive would let a mismatched closer rewrite
 * the fence's own, even a closed one, so that pair is left alone.
 */
const FENCE_OF: Record<string, RegExp> = {
  ")": /^\\left\(/,
  "]": /^\\left(\[|\\lbrack)/,
};
/** An opener with no "\left", as stored or pasted LaTeX can hold. */
const PLAIN_OPENER = /^(\(|\\lparen|\[|\\lbrack)$/;

/**
 * Where a closer typed at the caret belongs: just after the outermost of the
 * fractions, roots and scripts that end at the caret, when the fence it
 * closes holds them. Null otherwise.
 */
const stepOutOffset = (mf: MathfieldElement, key: string): number | null => {
  const info = (o: number) => mf.getElementInfo(o) ?? {};
  const depth = (o: number) => info(o).depth ?? 0;
  // At the end of a group, the next offset is the atom that holds the group.
  const holder = (o: number) =>
    o < mf.lastOffset && depth(o + 1) < depth(o) ? info(o + 1).latex ?? "" : "";
  // MathLive pairs a closer with a plain opener to its left, so the key
  // belongs where it is. Looks further left than the group, which only
  // leaves more keys to MathLive.
  const hasPlainOpener = (o: number) => {
    for (let p = o; p >= 0 && depth(p) >= depth(o); p -= 1) {
      if (PLAIN_OPENER.test(info(p).latex ?? "")) return true;
    }
    return false;
  };
  let offset = mf.position;
  while (STEP_OUT_OF.test(holder(offset))) {
    if (hasPlainOpener(offset)) return null;
    // A fence left open inside (pasted LaTeX) may be the one the key closes.
    if (holder(offset).includes("\\right.")) return null;
    offset += 1;
  }
  return offset !== mf.position && FENCE_OF[key].test(holder(offset))
    ? offset
    : null;
};

const onKeydown = (mf: MathfieldElement, event: KeyboardEvent) => {
  if (!Object.hasOwn(FENCE_OF, event.key) || event.ctrlKey || event.metaKey)
    return;
  if (event.isComposing) return;
  if (mf.mode !== "math" || mf.readOnly || !mf.selectionIsCollapsed) return;
  const offset = stepOutOffset(mf, event.key);
  if (offset !== null) setCaret(mf, offset);
};

/**
 * Moves the caret where a ")" or "]" typed into `mf` belongs, before MathLive
 * handles the key. Returns a function that stops it.
 */
const stepOutForClosers = (mf: MathfieldElement): (() => void) => {
  const listener = (event: KeyboardEvent) => onKeydown(mf, event);
  mf.addEventListener("keydown", listener, { capture: true });
  return () => mf.removeEventListener("keydown", listener, { capture: true });
};

export { stepOutForClosers };
