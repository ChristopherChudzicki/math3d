import "./mathlive";

import { convertLatexToMarkup, convertLatexToSpeakableText } from "mathlive";
import classNames from "classnames";
import React from "react";
import { isTypesettable, LATEX_SPAN } from "@math3d/parser";
import * as u from "@/util/styles/utils.module.css";
import * as styles from "./MathText.module.css";

/** MathLive's spoken form of `latex`, without the SSML breaks it adds. */
const spoken = (latex: string): string =>
  convertLatexToSpeakableText(latex)
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/**
 * MathLive's markup of `latex`; none if it isn't typesettable. A shared scene's
 * stored LaTeX can reach a message, and some of MathLive's commands write
 * HTML attributes.
 */
const markup = (latex: string): string | undefined =>
  isTypesettable(latex) ? convertLatexToMarkup(latex) : undefined;

/**
 * `text`, such as an error's message, with each `\(…\)` span (see
 * `latexSpan` in `@math3d/parser`) typeset. A screen reader reads the span's
 * spoken form instead. A span `markup` refuses shows its LaTeX as text.
 */
const MathText: React.FC<{ text: string }> = ({ text }) => {
  // With a capturing group, the odd pieces are the spans' LaTeX.
  const pieces = text.split(LATEX_SPAN);
  return pieces.map((piece, i) => {
    const html = i % 2 === 0 ? undefined : markup(piece);
    return html === undefined ? (
      // eslint-disable-next-line react/no-array-index-key
      <React.Fragment key={i}>{piece}</React.Fragment>
    ) : (
      // eslint-disable-next-line react/no-array-index-key
      <React.Fragment key={i}>
        <span
          aria-hidden="true"
          className={styles.typeset}
          // MathLive escapes text; `markup` refuses the commands that write
          // attributes.
          // eslint-disable-next-line react/no-danger
          dangerouslySetInnerHTML={{ __html: html }}
        />
        <span className={classNames(u.visuallyHidden, styles.spoken)}>
          {spoken(piece)}
        </span>
      </React.Fragment>
    );
  });
};

export default MathText;
