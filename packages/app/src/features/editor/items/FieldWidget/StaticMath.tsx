import React from "react";
import classNames from "classnames";
import TypesetMath from "@/ui/MathLive/TypesetMath";
import * as u from "@/util/styles/utils.module.css";
import styles from "./widget.module.css";

interface Props {
  value: string;
  className?: string;
}

/**
 * The words the app writes as bare letters. MathLive typesets them as a
 * product of variables, and would spell them out: "'T' 'R' 'U' 'E'". Also
 * matches a whole `\text{…}`, which is speakable as it is, but not with a
 * second `\text{}` inside.
 */
const BARE_WORDS = /\\text\{[^{}]*\}|\b(true|false|Infinity)\b/g;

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
      // The typeset text alone loses its layout: a matrix would copy as a list
      // of its entries, column by column.
      event.clipboardData.setData("text/plain", value);
      event.preventDefault();
    }}
  >
    <TypesetMath
      latex={value}
      spokenLatex={value.replace(BARE_WORDS, (match, word?: string) =>
        word ? String.raw`\text{${word}}` : match,
      )}
      className={styles.typeset}
    />
  </div>
);

export default StaticMath;
