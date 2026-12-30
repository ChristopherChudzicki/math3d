import React, { useId, useRef } from "react";
import { Icon } from "@iconify/react/offline";
import type { IconifyIcon } from "@iconify/react/offline";
import { Menu } from "@/ui/Menu";
import { useAppDispatch, useAppStore } from "@/store/hooks";
import { actions } from "@/store/scene/state/scene.slice";
import type { NewItem } from "@/store/scene/state/scene.slice";
import TypesetMath from "@/ui/MathLive/TypesetMath";
import { focusMainField } from "@/features/editor/items/templates/focusItem";
import { folder, groups } from "./entries";
import type { Entry } from "./entries";
import styles from "./AddObjectMenu.module.css";

/** Keeps an icon's space, so that labels line up. */
const BLANK: IconifyIcon = { body: "", width: 24, height: 24 };

type EntryItemProps = {
  entry: Entry;
  onChoose: (item: NewItem) => void;
};

/** A type's label and equation. The equation describes it, and isn't its name. */
const EntryItem: React.FC<EntryItemProps> = ({ entry, onChoose }) => {
  const { label, payload, equation, icon } = entry;
  const labelId = useId();
  const equationId = useId();
  return (
    <Menu.Item
      className={styles.item}
      icon={<Icon icon={icon ?? BLANK} />}
      aria-labelledby={labelId}
      aria-describedby={equation && equationId}
      onClick={() => onChoose(payload)}
      // Base UI takes a mouse release on an item as choosing it, once 200 ms
      // have passed since the press that opened the menu. Where the menu opens
      // over its trigger, a slow click on the trigger would add an object.
      onMouseUp={(event) => event.preventBaseUIHandler()}
    >
      <span className={styles.entry}>
        <span id={labelId}>{label}</span>
        {equation && (
          <span id={equationId} className={styles.equation}>
            <TypesetMath latex={equation} />
          </span>
        )}
      </span>
    </Menu.Item>
  );
};

type Props = {
  trigger: React.ReactElement;
  /** Adds at the end of the list, not after the selected object. */
  at?: "end";
  /** What the menu opens beside; by default, the trigger. */
  anchor?: React.RefObject<Element | null>;
  onOpenChange?: (isOpen: boolean) => void;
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
  anchor,
  onOpenChange,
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

  const add = (item: NewItem) => {
    dispatch(actions.addNewItem({ ...item, at }));
    addedId.current = store.getState().scene.activeItemId;
  };

  return (
    <Menu.Root onOpenChange={onOpenChange}>
      <Menu.Trigger render={trigger} />
      <Menu.Popup
        side="right"
        align="start"
        anchor={anchor}
        collisionAvoidance={BESIDE}
        className={styles.popup}
        finalFocus={finalFocus}
      >
        {groups.map(({ heading, entries }) => (
          <Menu.Group key={heading}>
            <Menu.GroupLabel className={styles.heading}>
              {heading}
            </Menu.GroupLabel>
            {entries.map((entry) => (
              <EntryItem key={entry.label} entry={entry} onChoose={add} />
            ))}
          </Menu.Group>
        ))}
        <Menu.Separator />
        <EntryItem entry={folder} onChoose={add} />
      </Menu.Popup>
    </Menu.Root>
  );
};

export default AddObjectMenu;
