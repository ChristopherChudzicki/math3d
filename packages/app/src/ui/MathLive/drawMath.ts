import "./mathlive";

import type { MathSpanElement } from "@math3d/math-live";
import { adoptStyles } from "./shadowStyles";
import { spoken } from "./spoken";

/**
 * Makes the math select and copy as part of the text around it, one rule each:
 * - MathLive makes its markup unselectable.
 * - Its hidden box of MathML would be copied too, on a line of its own, and
 *   can make a page scroll. Screen readers use the element's name instead.
 * - Its flex box would put the math on a line of its own in a copy. An inline
 *   box in its place would add a line box, about 5px taller.
 *
 * `--typeset-text-size`, set on a container, sizes `\text{}`.
 */
const STYLES = `
.ML__latex { -webkit-user-select: text; user-select: text; }
div:has(> math) { display: none; }
[part="render"] { display: contents !important; }
.ML__text { font-size: var(--typeset-text-size, 1em); }
`;

/**
 * A `ref` for MathLive's `<math-span>` that draws it on mount, named with the
 * app's spoken form. MathLive alone waits until it is about to scroll into
 * view, and drawing it then moves what is below.
 */
const drawMath = (math: MathSpanElement | null) => {
  if (!math) return;
  adoptStyles(math, STYLES);
  // MathLive keeps a name it is given. Its own says nothing for `\ne`, and
  // leaves `cases` unnamed.
  math.setAttribute("aria-label", spoken(math.textContent ?? ""));
  math.render();
};

/** A `ref` for an element given HTML: draws each `<math-span>` in it. */
const drawMathIn = (root: Element | null) => {
  root
    ?.querySelectorAll<MathSpanElement>("math-span")
    .forEach((math) => drawMath(math));
};

export { drawMath, drawMathIn };
