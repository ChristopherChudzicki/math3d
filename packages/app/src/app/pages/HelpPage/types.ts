import type { HelpGroup } from "./groups";

/** One Help reference entry, compiled from a markdown file in `docs/`. */
type HelpDoc = {
  /** Path under `docs/` without the extension, e.g. "trig/sin". */
  id: string;
  tags: HelpGroup[];
  keyboard: string;
  latex: string;
  /**
   * HTML, as `detailsHtml` is. Its math is in `<math-span>` elements, for
   * `drawMathIn` to draw.
   */
  summaryHtml: string;
  detailsHtml?: string;
};

export type { HelpDoc };
