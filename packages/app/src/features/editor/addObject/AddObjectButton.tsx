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
};

const AddObjectButton: React.FC<Props> = (props) => {
  const anchor = useRef<HTMLDivElement>(null);
  const setIsOpen = useSetIsAddMenuOpen();
  const after = useAppSelector(select.insertAfterItem);
  const placeId = useId();
  return (
    <div ref={anchor} className={props.className}>
      <AddObjectMenu
        anchor={anchor}
        onOpenChange={setIsOpen}
        trigger={
          <Button className={styles.trigger} aria-describedby={placeId}>
            Add Object
          </Button>
        }
      />
      {/* The "New object" marker, for those who can't see it. */}
      <span id={placeId} className={u.visuallyHidden}>
        Adds {placeLabel(after)}
      </span>
    </div>
  );
};

export default AddObjectButton;
