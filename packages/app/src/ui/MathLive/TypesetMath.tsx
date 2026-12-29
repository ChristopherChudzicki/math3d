import React from "react";
import { drawMath } from "./drawMath";

interface Props {
  latex: string;
  className?: string;
}

/**
 * `latex` typeset. A screen reader reads it as an image named with its spoken
 * form. LaTeX that MathLive refuses shows as text.
 */
const TypesetMath: React.FC<Props> = ({ latex, className }) => (
  // A new span for new LaTeX: `drawMath` names a span only as it mounts.
  <math-span key={latex} ref={drawMath} class={className}>
    {latex}
  </math-span>
);

export default TypesetMath;
