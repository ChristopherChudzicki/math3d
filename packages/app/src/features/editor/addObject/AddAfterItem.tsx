import React from "react";
import type { MathItem } from "@math3d/mathitem-configs";
import { useAppSelector } from "@/store/hooks";
import * as select from "@/store/scene/state/selectors";
import AddObjectMenu from "./AddObjectMenu";
import NewObjectMarker from "./NewObjectMarker";
import placeLabel from "./placeLabel";
import styles from "./AddAfterItem.module.css";

type Props = {
  item: MathItem;
  /** What the menu opens beside. */
  anchor: React.RefObject<Element | null>;
};

/**
 * What the selected object has on its bottom edge, where a new object goes: the
 * Add Object menu's marker, and "+ Add", which shows only while it has focus or
 * its menu is open. A pointer reaches the Add Object button easily; Tab
 * doesn't. The parent must be positioned.
 */
const AddAfterItem: React.FC<Props> = ({ item, anchor }) => {
  const number = useAppSelector(select.itemNumber(item.id));
  return (
    <>
      <NewObjectMarker />
      <AddObjectMenu
        anchor={anchor}
        trigger={
          <button
            type="button"
            className={styles.button}
            aria-label={`Add object ${placeLabel(item, number)}`}
          >
            + Add
          </button>
        }
      />
    </>
  );
};

export default AddAfterItem;
