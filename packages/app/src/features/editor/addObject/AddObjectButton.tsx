import React, { useId, useRef } from "react";
import Button from "@/ui/Button";
import { useAppSelector } from "@/store/hooks";
import * as select from "@/store/scene/state/selectors";
import * as u from "@/util/styles/utils.module.css";
import AddObjectMenu from "./AddObjectMenu";
import { useSetIsAddMenuOpen } from "./AddMenuOpenContext";
import placeLabel from "./placeLabel";
import styles from "./AddObjectButton.module.css";

type Props = {
  className?: string;
  /** Whether the scene is still loading, so there is no list to add to yet. */
  loading?: boolean;
};

const AddObjectButton: React.FC<Props> = ({ className, loading }) => {
  const anchor = useRef<HTMLDivElement>(null);
  const setIsOpen = useSetIsAddMenuOpen();
  // The text, not the item, which changes on every frame as its slider plays.
  const place = useAppSelector((state) => {
    const after = select.insertAfterItem(state);
    return placeLabel(after, after && select.itemNumbers(state)[after.id]);
  });
  const placeId = useId();
  return (
    <div ref={anchor} className={className}>
      <AddObjectMenu
        anchor={anchor}
        onOpenChange={setIsOpen}
        trigger={
          <Button
            className={styles.trigger}
            aria-describedby={placeId}
            loading={loading}
          >
            Add Object
          </Button>
        }
      />
      {/* The "New object" marker, for those who can't see it. */}
      <span id={placeId} className={u.visuallyHidden}>
        Adds {place}
      </span>
    </div>
  );
};

export default AddObjectButton;
