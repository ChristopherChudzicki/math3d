import mergeClassNames from "classnames";
import React, { useCallback, useLayoutEffect, useRef, useState } from "react";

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
  const scrollableRef = useRef<HTMLDivElement>(null);
  const [paddingBottom, setPaddingBottom] = useState(bottomInset);
  if (bottomInset > paddingBottom) setPaddingBottom(bottomInset);
  // Once the inset shrinks, remove only the padding below the visible part.
  // Removing more would slide the list out from under a press that is held;
  // keeping it would let the whole list scroll out of view in a short window.
  const trimPadding = useCallback(() => {
    const el = scrollableRef.current;
    if (!el) return;
    const below = el.scrollHeight - el.clientHeight - el.scrollTop;
    // The heights are rounded, so at the end this can be up to 1. Trimming that
    // scrolls the list in Firefox, which trims again, and the list drifts.
    if (below <= 1) return;
    // From the page, as `below` is, not from the state: two scrolls can come
    // before a render, and each would trim the same padding.
    const padding = parseFloat(el.style.paddingBottom);
    setPaddingBottom(Math.max(bottomInset, padding - below));
  }, [bottomInset]);
  useLayoutEffect(trimPadding, [trimPadding]);
  return (
    <div className={className} ref={rootRef}>
      <div
        ref={scrollableRef}
        className={mergeClassNames(styles.scrollable, {
          [styles.events]: allowPointerEvents,
        })}
        style={{ paddingBottom, scrollPaddingBottom: bottomInset }}
        onScroll={trimPadding}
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
