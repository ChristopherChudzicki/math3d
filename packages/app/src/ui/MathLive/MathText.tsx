import React from "react";
import { isTypesettable, LATEX_SPAN } from "@math3d/parser";
import TypesetMath from "./TypesetMath";

/**
 * `text`, such as an error's message, with each `\(…\)` span (see
 * `latexSpan` in `@math3d/parser`) typeset. A screen reader reads the span's
 * spoken form instead.
 *
 * A span that isn't typesettable shows its LaTeX as text. A shared scene's
 * stored LaTeX can reach a message, and some of MathLive's commands write HTML
 * attributes, such as an `id`.
 */
const MathText: React.FC<{ text: string }> = ({ text }) => {
  // With a capturing group, the odd pieces are the spans' LaTeX.
  const pieces = text.split(LATEX_SPAN);
  return pieces.map((piece, i) => (
    // eslint-disable-next-line react/no-array-index-key
    <React.Fragment key={i}>
      {i % 2 === 1 && isTypesettable(piece) ? (
        <TypesetMath latex={piece} />
      ) : (
        piece
      )}
    </React.Fragment>
  ));
};

export default MathText;
