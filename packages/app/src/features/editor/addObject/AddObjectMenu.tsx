import React, { useRef } from "react";
import { Menu } from "@/ui/Menu";
import { useAppDispatch, useAppStore } from "@/store/hooks";
import { actions } from "@/store/scene/state/scene.slice";
import { focusMainField } from "@/features/editor/items/templates/focusItem";
import entries from "./entries";
import styles from "./AddObjectMenu.module.css";

type Props = {
  trigger: React.ReactElement;
  /** Adds at the end of the list, not after the selected object. */
  at?: "end";
  side?: "bottom" | "right";
  /** What the menu opens beside; by default, the trigger. */
  anchor?: HTMLElement | null;
};

/**
 * Beside the list there is usually room for the whole menu, and above or below
 * its trigger there isn't. Where there is no room beside either, as on a phone,
 * it moves over the trigger to stay inside the window.
 */
const BESIDE = { side: "shift", align: "shift" } as const;

/** The menu of object types. Choosing one adds it and focuses its main field. */
const AddObjectMenu: React.FC<Props> = ({
  trigger,
  at,
  side = "bottom",
  anchor,
}) => {
  const dispatch = useAppDispatch();
  const store = useAppStore();
  const addedId = useRef<string>(undefined);

  const finalFocus = () => {
    const id = addedId.current;
    addedId.current = undefined;
    if (id === undefined) return true;
    // Adding can remove the trigger. Base UI then calls this before the new
    // object's form is in the document.
    queueMicrotask(() => focusMainField(id));
    return false;
  };

  return (
    <Menu.Root>
      <Menu.Trigger
        render={trigger}
        onMouseDown={(event) => {
          // The first press of a double-click on an object selects it, which
          // can put its trigger under the second.
          if (event.detail > 1) event.preventBaseUIHandler();
        }}
      />
      <Menu.Popup
        side={side}
        align="start"
        anchor={anchor}
        collisionAvoidance={side === "right" ? BESIDE : undefined}
        // The list scrolls as the math keyboard closes, and would move the menu
        // from under a finger.
        disableAnchorTracking={side === "right"}
        className={styles.popup}
        finalFocus={finalFocus}
      >
        {entries.map(({ label, payload }) => (
          <Menu.Item
            key={label}
            onClick={() => {
              dispatch(actions.addNewItem({ ...payload, at }));
              addedId.current = store.getState().scene.activeItemId;
            }}
          >
            {label}
          </Menu.Item>
        ))}
      </Menu.Popup>
    </Menu.Root>
  );
};

export default AddObjectMenu;
