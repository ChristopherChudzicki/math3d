import mergeClassNames from "classnames";
import React, { useEffect, useRef, useState } from "react";

import { scrollFocusedFieldIntoView } from "@/util/scrollFieldIntoView";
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
  const previousInset = useRef(bottomInset);
  // Focusing a math field can open the math keyboard, which then covers it.
  // Only as it opens: as it closes, the user may have scrolled elsewhere.
  useEffect(() => {
    const grew = bottomInset > previousInset.current;
    previousInset.current = bottomInset;
    if (grew && rootRef.current) scrollFocusedFieldIntoView(rootRef.current);
  }, [bottomInset]);
  return (
    <div className={className} ref={rootRef}>
      <div
        className={mergeClassNames(styles.scrollable, {
          [styles.events]: allowPointerEvents,
        })}
        style={{ paddingBottom: bottomInset, scrollPaddingBottom: bottomInset }}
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
