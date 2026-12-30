import React, { useEffect, useRef } from "react";
import { useIsAddMenuOpen } from "./AddMenuOpenContext";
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
 * While the Add Object button's menu is open, a line on the bottom edge of the
 * parent, where the new object goes. The parent must be positioned.
 *
 * A hint only, since the list scrolls to the new object anyway:
 * - A new folder goes after the whole folder that holds the line.
 * - The Setup tab shows no line: objects are added to Main.
 * - A collapsed folder hides the line on an object inside it.
 */
const NewObjectMarker: React.FC = () =>
  useIsAddMenuOpen() ? <Marker /> : null;

export default NewObjectMarker;
