import React, { useEffect, useRef } from "react";
import { useIsHeaderMenuOpen } from "./HeaderMenuContext";
import styles from "./NewObjectMarker.module.css";

const Marker: React.FC = () => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest" });
  }, []);
  return (
    <div ref={ref} className={styles.marker} aria-hidden="true">
      <span className={styles.label}>New object</span>
    </div>
  );
};

/**
 * While the header's Add Object menu is open, a line on the bottom edge of the
 * parent, where the new object goes. The parent must be positioned.
 */
const NewObjectMarker: React.FC = () =>
  useIsHeaderMenuOpen() ? <Marker /> : null;

export default NewObjectMarker;
