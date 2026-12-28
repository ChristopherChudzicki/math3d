import React from "react";
import classNames from "classnames";
import { convertLatexToMarkup } from "mathlive";
import spoken from "@/ui/MathLive/spoken";
import * as u from "@/util/styles/utils.module.css";
import styles from "./widget.module.css";

interface Props {
  value: string;
  className?: string;
}

/**
 * The values the app writes as bare letters. MathLive typesets them as a
 * product of variables, and would spell them out: "'T' 'R' 'U' 'E'".
 */
const BARE_WORDS = /\b(true|false|Infinity)\b/g;

/**
 * Math that is never edited, laid out like the math fields beside it. A screen
 * reader reads its spoken form as text.
 */
const StaticMath: React.FC<Props> = ({ value, className }) => (
  <div
    className={classNames(
      u.alignSelfCenter,
      styles["static-math"],
      styles["field-widget"],
      className,
    )}
    // A drag across the math selects it to copy, rather than moving the item.
    data-dndkit-no-drag
    onCopy={(event) => {
      // The typeset text of a matrix or fraction, out of its layout, is other
      // math: a 2 by 2 matrix would paste into a field as `[1324]`.
      event.clipboardData.setData("text/plain", value);
      event.preventDefault();
    }}
  >
    <span
      aria-hidden="true"
      className={styles.typeset}
      // MathLive escapes the text and attribute values it writes.
      // eslint-disable-next-line react/no-danger
      dangerouslySetInnerHTML={{ __html: convertLatexToMarkup(value) }}
    />
    <span className={classNames(u.visuallyHidden, styles.spoken)}>
      {spoken(value.replace(BARE_WORDS, String.raw`\text{$1}`))}
    </span>
  </div>
);

export default StaticMath;
