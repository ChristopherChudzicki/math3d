import React from "react";
import fade from "@/ui/delayedFadeIn.module.css";
import styles from "./ItemsPlaceholder.module.css";

/** Each row's bar widths: a description over its math. */
const ROWS = [
  ["35%", "70%"],
  ["50%", "45%"],
  ["30%", "85%"],
  ["45%", "60%"],
  ["40%", "75%"],
];

/** Gray rows in place of a scene's items until it loads. */
const ItemsPlaceholder: React.FC = () => (
  <div
    aria-hidden="true"
    data-testid="items-placeholder"
    className={fade.delayedFadeIn}
  >
    {ROWS.map(([description, math]) => (
      <div key={description} className={styles.row}>
        <div className={styles.bar} style={{ width: description }} />
        <div className={styles.bar} style={{ width: math }} />
      </div>
    ))}
  </div>
);

export default ItemsPlaceholder;
