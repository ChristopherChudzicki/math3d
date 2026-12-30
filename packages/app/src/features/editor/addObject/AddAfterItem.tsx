import React from "react";
import { MathItemType } from "@math3d/mathitem-configs";
import type { MathItem } from "@math3d/mathitem-configs";
import itemLabel from "@/store/scene/itemLabel";
import { useIsDragging } from "@/ui/dnd";
import AddObjectMenu from "./AddObjectMenu";
import NewObjectMarker from "./NewObjectMarker";
import styles from "./AddAfterItem.module.css";

type Props = {
  item: MathItem;
  /** What the menu opens beside. */
  anchor: HTMLElement | null;
};

/**
 * What the selected object has on its bottom edge, where a new object goes: the
 * header menu's marker, and "+ Add", which shows only with keyboard focus. A
 * pointer reaches the header easily; Tab doesn't. The parent must be positioned.
 */
const AddAfterItem: React.FC<Props> = ({ item, anchor }) => {
  // Otherwise the dragged copy and the faded original would each show one.
  const isDragging = useIsDragging();
  if (isDragging) return null;
  const where = item.type === MathItemType.Folder ? "to" : "after";
  return (
    <>
      <NewObjectMarker />
      <AddObjectMenu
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
    </>
  );
};

export default AddAfterItem;
