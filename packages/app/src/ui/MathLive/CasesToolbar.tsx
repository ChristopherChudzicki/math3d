import React, { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import type { MathfieldElement } from "@math3d/math-live";
import Button from "@/ui/Button";
import { Popover } from "@/ui/Popover";
import {
  addPiece,
  casesPosition,
  removePiece,
  type CasesPosition,
} from "./cases";
import * as styles from "./CasesToolbar.module.css";

/** The piece commands, and when each applies. */
const pieceActions = [
  {
    label: "+ above",
    name: "Add piece above",
    run: (mf: MathfieldElement) => addPiece(mf, "above"),
    enabled: () => true,
  },
  {
    label: "+ below",
    name: "Add piece below",
    run: (mf: MathfieldElement) => addPiece(mf, "below"),
    // Below "otherwise" would never be reached.
    enabled: (position: CasesPosition) => !position.otherwise,
  },
  {
    label: "− remove",
    name: "Remove piece",
    run: removePiece,
    enabled: (position: CasesPosition) => position.rows > 1,
  },
] as const;

/** Where the caret is in a `cases` while `mf` has focus. */
const useCasesPosition = (mf: MathfieldElement) => {
  const [position, setPosition] = useState<CasesPosition | null>(null);
  useEffect(() => {
    let focused = false;
    const sync = () => setPosition(focused ? casesPosition(mf) : null);
    const update = (event: Event) => {
      if (event.type === "focus") focused = true;
      if (event.type === "blur") focused = false;
      sync();
    };
    // Close synchronously on Escape, and on a Tab that leaves the field: the
    // open popup is next in tab order and would take the Tab, and an
    // enclosing popover ignores Escape while this one is open.
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" && event.key !== "Tab") return;
      const staysInField =
        event.key === "Tab" &&
        !event.ctrlKey &&
        !event.metaKey &&
        casesPosition(mf) !== null;
      if (staysInField) return;
      // eslint-disable-next-line @eslint-react/dom-no-flush-sync -- closed before the enclosing popover sees the key
      flushSync(() => setPosition(null));
    };
    const events = ["selection-change", "input", "focus", "blur"];
    events.forEach((name) => mf.addEventListener(name, update));
    mf.addEventListener("keydown", onKeydown, { capture: true });
    return () => {
      events.forEach((name) => mf.removeEventListener(name, update));
      mf.removeEventListener("keydown", onKeydown, { capture: true });
    };
  }, [mf]);
  return position;
};

/**
 * Buttons above a math field to add and remove pieces of the `cases` holding
 * the caret. They never take focus, so the caret stays where it was.
 */
const CasesToolbar: React.FC<{ mf: MathfieldElement }> = ({ mf }) => {
  const position = useCasesPosition(mf);
  return (
    <Popover.Root open={!!position}>
      <Popover.Popup
        aria-label="Pieces"
        anchor={mf}
        side="top"
        align="end"
        initialFocus={false}
        finalFocus={false}
      >
        <div role="toolbar" aria-label="Pieces" className={styles.toolbar}>
          {pieceActions.map((action) => (
            <Button
              key={action.name}
              size="sm"
              variant="ghost"
              className={styles.button}
              aria-label={action.name}
              disabled={!position || !action.enabled(position)}
              // Keeps focus, and so the caret, in the math field.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => action.run(mf)}
            >
              {action.label}
            </Button>
          ))}
        </div>
      </Popover.Popup>
    </Popover.Root>
  );
};

export default CasesToolbar;
export { pieceActions };
