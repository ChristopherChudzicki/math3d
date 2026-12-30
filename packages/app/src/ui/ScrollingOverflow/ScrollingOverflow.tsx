import mergeClassNames from "classnames";
import React, { useRef, useState } from "react";

import styles from "./ScrollingOverflow.module.css";

type Props = {
  className?: string;
  /** Height at the bottom, in px, that something else covers. */
  bottomInset?: number;
  children?: React.ReactNode;
};

const ScrollingYOverflowX: React.FC<Props> = ({
  className,
  bottomInset = 0,
  children,
}) => {
  const [allowPointerEvents, setAllowPointerEvents] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  // The largest inset so far. If the padding shrank with the inset, the end of
  // the list would slide down, out from under a press that is held there.
  const [paddingBottom, setPaddingBottom] = useState(bottomInset);
  if (bottomInset > paddingBottom) setPaddingBottom(bottomInset);
  return (
    <div className={className} ref={rootRef}>
      <div
        className={mergeClassNames(styles.scrollable, {
          [styles.events]: allowPointerEvents,
        })}
        style={{ paddingBottom, scrollPaddingBottom: bottomInset }}
        onPointerMove={(e) => {
          const { current: rootEl } = rootRef;
          if (!rootEl) return;
          const rect = rootEl.getBoundingClientRect();

          const isPointerInRootRect =
            e.clientX > rect.left &&
            e.clientX < rect.right &&
            e.clientY > rect.top &&
            e.clientY < rect.bottom;

          if (isPointerInRootRect && !allowPointerEvents) {
            setAllowPointerEvents(true);
          }
          if (!isPointerInRootRect && allowPointerEvents) {
            setAllowPointerEvents(false);
          }
        }}
      >
        {children}
      </div>
    </div>
  );
};

export default ScrollingYOverflowX;
