import React, { useRef } from "react";
import { Menu } from "@/ui/Menu";
import { useAppDispatch, useAppStore } from "@/store/hooks";
import { actions } from "@/store/scene/state/scene.slice";
import { focusMainField } from "@/features/editor/items/templates/focusItem";
import entries from "./entries";
import styles from "./AddObjectMenu.module.css";

type Props = {
  trigger: React.ReactElement;
};

/** The menu of object types. Choosing one adds it and focuses its main field. */
const AddObjectMenu: React.FC<Props> = ({ trigger }) => {
  const dispatch = useAppDispatch();
  const store = useAppStore();
  const addedId = useRef<string>(undefined);

  const finalFocus = () => {
    const id = addedId.current;
    addedId.current = undefined;
    if (id === undefined) return true;
    focusMainField(id);
    return false;
  };

  return (
    <Menu.Root>
      <Menu.Trigger render={trigger} />
      <Menu.Popup
        align="start"
        className={styles.popup}
        finalFocus={finalFocus}
      >
        {entries.map(({ label, payload }) => (
          <Menu.Item
            key={label}
            onClick={() => {
              dispatch(actions.addNewItem(payload));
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
