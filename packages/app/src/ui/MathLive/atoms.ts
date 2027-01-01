import type { MathfieldElement } from "@math3d/math-live";

/*
 * MathLive's API can't say what holds the caret, so the editing rules read it
 * from `getElementInfo`, which gives each offset's depth and LaTeX. That
 * relies on an ordering MathLive (0.111) doesn't document: an atom's offset
 * follows its children's. The E2E tests in mathfield.test.ts and
 * mathfield-grammar.test.ts catch a change.
 */

/** The LaTeX of the atom at `offset`, or "" where there is none. */
const latexAt = (mf: MathfieldElement, offset: number): string =>
  mf.getElementInfo(offset)?.latex ?? "";

/** The depth of the atom at `offset`, or 0 where there is none. */
const depthAt = (mf: MathfieldElement, offset: number): number =>
  mf.getElementInfo(offset)?.depth ?? 0;

/**
 * The offsets of the atoms that hold the one at `offset`, innermost first:
 * the next offset at each shallower depth.
 */
const enclosing = (mf: MathfieldElement, offset: number): number[] => {
  const holders: number[] = [];
  let depth = depthAt(mf, offset);
  for (let o = offset + 1; o <= mf.lastOffset && depth > 0; o += 1) {
    if (depthAt(mf, o) < depth) {
      depth = depthAt(mf, o);
      holders.push(o);
    }
  }
  return holders;
};

/** The LaTeX of a space inside a `\text{}`. */
const TEXT_SPACE = "\\text{ }";

/* eslint-disable no-param-reassign -- MathLive takes both by assignment */

/** Puts the caret at `offset`. */
const setCaret = (mf: MathfieldElement, offset: number) => {
  mf.position = offset;
};

/** Selects from `anchor` to `focus`, the end that moves. */
const select = (mf: MathfieldElement, anchor: number, focus: number) => {
  mf.selection = {
    ranges: [[Math.min(anchor, focus), Math.max(anchor, focus)]],
    direction: focus < anchor ? "backward" : "forward",
  };
};

/* eslint-enable no-param-reassign */

export { depthAt, enclosing, latexAt, select, setCaret, TEXT_SPACE };
