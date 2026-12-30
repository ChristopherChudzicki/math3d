import React from "react";
import { MathItemType } from "@math3d/mathitem-configs";
import type { MathItem } from "@math3d/mathitem-configs";
import itemLabel from "@/store/scene/itemLabel";
import { useIsDragging } from "@/ui/dnd";
import AddObjectMenu from "./AddObjectMenu";
import styles from "./AddAfterItem.module.css";

type Props = {
  item: MathItem;
  /** What the menu opens beside. */
  anchor: HTMLElement | null;
};

/**
 * "+ Add" on the bottom edge of the selected object, which is where the new
 * object goes. The parent must be positioned.
 */
const AddAfterItem: React.FC<Props> = ({ item, anchor }) => {
  // Otherwise the dragged copy and the faded original would each show one.
  const isDragging = useIsDragging();
  if (isDragging) return null;
  const where = item.type === MathItemType.Folder ? "to" : "after";
  return (
    <AddObjectMenu
      side="right"
      anchor={anchor}
      trigger={
        <button
          type="button"
          className={styles.button}
          aria-label={`Add object ${where} ${itemLabel(item)}`}
        >
          + Add
        </button>
      }
    />
  );
};

export default AddAfterItem;
