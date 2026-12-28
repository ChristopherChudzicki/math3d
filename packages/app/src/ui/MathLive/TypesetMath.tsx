import "./mathlive";

import { convertLatexToMarkup } from "mathlive";
import classNames from "classnames";
import React from "react";
import * as u from "@/util/styles/utils.module.css";
import * as styles from "./TypesetMath.module.css";
import { spoken } from "./spoken";

/**
 * MathLive's markup of `latex`; none if MathLive refuses it, as it does a link
 * with a bad URL.
 */
const markup = (latex: string): string | undefined => {
  try {
    return convertLatexToMarkup(latex);
  } catch {
    return undefined;
  }
};

interface Props {
  latex: string;
  /** What to speak, if MathLive speaks `latex` badly. */
  spokenLatex?: string;
  /** For the typeset math, which screen readers don't see. */
  className?: string;
}

/**
 * `latex` typeset for sight, and in its spoken form for a screen reader. LaTeX
 * that MathLive refuses shows as text.
 */
const TypesetMath: React.FC<Props> = ({
  latex,
  spokenLatex = latex,
  className,
}) => {
  const html = markup(latex);
  if (html === undefined) return latex;
  return (
    <>
      <span
        aria-hidden="true"
        className={classNames(styles.typeset, className)}
        // MathLive escapes the text and attribute values it writes.
        // eslint-disable-next-line react/no-danger
        dangerouslySetInnerHTML={{ __html: html }}
      />
      <span className={classNames(u.visuallyHidden, styles.spoken)}>
        {spoken(spokenLatex)}
      </span>
    </>
  );
};

export default TypesetMath;
